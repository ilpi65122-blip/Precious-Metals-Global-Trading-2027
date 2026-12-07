// Test harness (docs/api-contract.md, 5). PGlite in memory by default; PostgreSQL when PMGT_TEST_DB=pg (DATABASE_URL).
import 'dotenv/config';
import type { FastifyInstance } from 'fastify';
import { openPglite, openPostgres, asReader, type Db } from './db/db.js';
import { rebuildSchema } from './db/migrate.js';
import { seed } from '../seed/seed.js';
import { people, orgOf, type PersonaKey } from '../seed/cast.js';
import { buildApp } from './app.js';
import { faults, type FaultPoint } from './engine/faults.js';
import { runOnce, type ServiceClient } from './jarvis/worker.js';

export interface Res { status: number; body: string; headers: Record<string, any>; json(): any }

export class Client {
  cookie: string | null = null;
  constructor(private app: FastifyInstance) {}

  private track(r: any): Res {
    const set = r.headers['set-cookie'];
    for (const c of ([] as string[]).concat(set ?? [])) {
      const [pair] = c.split(';');
      const [name, value] = pair.split('=');
      if (name !== 'pmgt_session') continue;
      this.cookie = value && !/expires=Thu, 01 Jan 1970/i.test(c) && !/max-age=0/i.test(c) ? `${name}=${value}` : null;
    }
    return { status: r.statusCode, body: r.body, headers: r.headers, json: () => JSON.parse(r.body) };
  }
  private h(extra: Record<string, string> = {}) { return { ...(this.cookie ? { cookie: this.cookie } : {}), ...extra }; }

  async get(url: string): Promise<Res> { return this.track(await this.app.inject({ method: 'GET', url, headers: this.h() })); }
  async post(url: string, json?: unknown, headers: Record<string, string> = {}): Promise<Res> {
    return this.track(await this.app.inject({ method: 'POST', url, headers: this.h({ 'content-type': 'application/json', ...headers }), payload: JSON.stringify(json ?? {}) }));
  }
  async postForm(url: string, fields: Record<string, string> = {}): Promise<Res> {
    return this.track(await this.app.inject({ method: 'POST', url, headers: this.h({ 'content-type': 'application/x-www-form-urlencoded' }), payload: new URLSearchParams(fields).toString() }));
  }
}

export interface TestApp {
  app: FastifyInstance;
  db: Db;
  personas: Record<PersonaKey, { userId: string; orgId: string; membershipId: string }>;
  as(p: PersonaKey): Promise<Client>;
  anonymous(): Client;
  sqlAs(p: PersonaKey, sql: string, params?: unknown[]): Promise<any[]>;
  sqlOperator(sql: string, params?: unknown[]): Promise<any[]>;
  sqlAdmin(sql: string, params?: unknown[]): Promise<any[]>;
  faults: { failOnce(point: FaultPoint): void };
  /** m5: the JARVIS worker, run in-process through the same HTTP routes and token as the separate program. */
  jarvis: {
    token: string;
    /** One pass of the worker (read events, propose, acknowledge). */
    tick(opts?: { crashBeforeAck?: boolean }): Promise<{ paused: boolean; events: number; proposed: number; refused: number }>;
    /** A raw call to the service routes with any (or no) token. */
    call(method: 'GET' | 'POST', path: string, body?: unknown, token?: string | null): Promise<Res>;
  };
  close(): Promise<void>;
}

export async function createTestApp(): Promise<TestApp> {
  let db: Db;
  if (process.env.PMGT_TEST_DB === 'pg') {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('npm run test:pg needs DATABASE_URL (a PostgreSQL database that may be wiped)');
    db = await openPostgres(url);
  } else {
    db = await openPglite();
  }
  await db.tx((tx) => rebuildSchema(tx, seed));
  const jarvisToken = 'synthetic-test-token-for-the-jarvis-worker-0123456789';
  const app = await buildApp({ db, cookieSecret: 'test-secret-not-used-outside-tests-0123456789', jarvisToken });
  await app.ready();

  const personas = Object.fromEntries(people.map((p) => [p.key, { userId: p.userId, orgId: orgOf(p.org).id, membershipId: p.membershipId }])) as TestApp['personas'];

  return {
    app, db, personas,
    async as(p) {
      const c = new Client(app);
      const r = await c.postForm('/sign-in', { persona: p });
      if (r.status !== 303 || !c.cookie) throw new Error(`sign-in as ${p} refused (${r.status} → ${r.headers.location})`);
      return c;
    },
    anonymous: () => new Client(app),
    sqlAs: (p, sql, params) => asReader(db, { role: 'app', userId: personas[p].userId, orgId: personas[p].orgId }, (tx) => tx.query(sql, params)),
    sqlOperator: (sql, params) => asReader(db, { role: 'operator' }, (tx) => tx.query(sql, params)),
    sqlAdmin: (sql, params) => db.tx((tx) => tx.query(sql, params)),
    faults: { failOnce: (point) => faults.failOnce(point) },
    jarvis: (() => {
      const call = async (method: 'GET' | 'POST', path: string, body?: unknown, token: string | null = jarvisToken): Promise<Res> => {
        const r = await app.inject({ method, url: path, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, payload: method === 'POST' ? JSON.stringify(body ?? {}) : undefined });
        return { status: r.statusCode, body: r.body, headers: r.headers, json: () => JSON.parse(r.body) };
      };
      const client: ServiceClient = {
        get: async (p) => { const r = await call('GET', p); return { status: r.status, json: r.json() }; },
        post: async (p, b) => { const r = await call('POST', p, b); return { status: r.status, json: r.json() }; },
      };
      return { token: jarvisToken, call, tick: (opts) => runOnce(client, opts) };
    })(),
    async close() { await app.close(); await db.close(); },
  };
}
