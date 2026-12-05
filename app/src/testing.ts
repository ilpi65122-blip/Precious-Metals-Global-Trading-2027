// Test harness (docs/api-contract.md, 5). PGlite in memory by default; PostgreSQL when PMGT_TEST_DB=pg (DATABASE_URL).
import 'dotenv/config';
import type { FastifyInstance } from 'fastify';
import { openPglite, openPostgres, asReader, type Db } from './db/db.js';
import { rebuildSchema } from './db/migrate.js';
import { seed } from '../seed/seed.js';
import { people, orgOf, type PersonaKey } from '../seed/cast.js';
import { buildApp } from './app.js';
import { faults, type FaultPoint } from './engine/faults.js';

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
  const app = await buildApp({ db, cookieSecret: 'test-secret-not-used-outside-tests-0123456789' });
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
    async close() { await app.close(); await db.close(); },
  };
}
