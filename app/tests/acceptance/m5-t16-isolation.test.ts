// T16 JARVIS isolation: the worker's token is refused on `/api` and on pages; no token, a wrong token or a session cookie
// → 401 on `/jarvis-api`; an event context excludes room messages, agenda texts, notes, correction reasons, names of
// people and, in a `quote` context, another supplier's figures; the worker imports nothing from the app and no database
// (design review part 5 T16; 4.3 "JARVIS isolation"; 3.4 "Hidden from JARVIS"; BLUEPRINT ch. 7; contract 9.4).
// SYNTHETIC DEMO: synthetic personas, lot and prices only. Marker strings are synthetic.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { expectError } from './helpers.js';
import { CASE_1, ok, playStory } from './m2-helpers.js';
import { correct } from './m3-helpers.js';
import { roomAct, openRoom, MSG_ANA, MSG_CARA, NOTE_ANA, NOTE_CARA, AGENDA_ANA } from './m4-helpers.js';
import { type Story, jarvisStory, events, postTask, ackEvent, reviewAndAsk, caraR2 } from './m5-helpers.js';
import { people } from '../../seed/cast.js';

const SERVICE = [
  ['GET', '/jarvis-api/events', undefined],
  ['POST', '/jarvis-api/tasks', { eventSeq: 1, kind: 'deadline_watch', lines: [{ text: 'x', cites: ['RFQ-0001'] }] }],
  ['POST', '/jarvis-api/events/1/ack', {}],
] as const;
const API_ROUTES = ['/api/me', '/api/cases', `/api/cases/${CASE_1}`, `/api/cases/${CASE_1}/jarvis`, '/api/jarvis/queue', '/api/tower/jarvis', `/api/cases/${CASE_1}/comparison`, `/api/cases/${CASE_1}/quotes`];
const PAGES = ['/desk', `/cases/${CASE_1}`, '/tower', '/tower/audit', '/org'];

describe('T16 the token and the routes', () => {
  let t: TestApp;
  const bearer = (url: string, method: 'GET' | 'POST' = 'GET', payload?: unknown) => t.app.inject({ method, url, headers: { authorization: `Bearer ${t.jarvis.token}`, 'content-type': 'application/json' }, payload: payload === undefined ? undefined : JSON.stringify(payload) });
  beforeAll(async () => { t = await createTestApp(); await jarvisStory(t); });
  afterAll(async () => { await t.close(); });

  for (const url of API_ROUTES) {
    it(`the worker's token on GET ${url.replace(CASE_1, ':id')} → 404 with no data [T16; contract 9.4 "on /api/* it is 404 like any request without a session"]`, async () => {
      const r = await bearer(url);
      expect(r.statusCode).toBe(404);
      expect(JSON.parse(r.body)).toEqual({ error: { status: 404, code: 'not_found', message: 'Not found' } });
    });
  }

  it('the worker\'s token on POST /api/actions (`jarvis.pause`, `case.open`) → 404, nothing written [T16]', async () => {
    const before = (await t.sqlAdmin('select count(*)::int as n from cases'))[0].n;
    for (const action of ['jarvis.pause', 'case.open']) expect((await bearer('/api/actions', 'POST', { action, payload: {} })).statusCode, action).toBe(404);
    expect((await t.sqlAdmin('select paused from jarvis_state'))[0].paused).toBe(false);
    expect((await t.sqlAdmin('select count(*)::int as n from cases'))[0].n).toBe(before);
  });

  for (const url of PAGES) {
    it(`the worker's token on the page ${url.replace(CASE_1, ':id')} → not signed in: no page data [T16; contract 9.4 "on pages it is not signed in"]`, async () => {
      const r = await bearer(url);
      const anon = await t.anonymous().get(url);
      expect(r.statusCode).toBe(anon.status); // exactly what a visitor without a session gets
      expect(r.statusCode).not.toBe(200);
      for (const marker of ['RFQ-0001', '49.80', 'jv-task', 'Quillstone', 'Velmora', 'jv-health']) expect(r.body, marker).not.toContain(marker);
    });
  }

  for (const [method, path, body] of SERVICE) {
    it(`${method} ${path} without a token → 401 [T16; contract 9.4 "No or a wrong token → 401 on all three"]`, async () => {
      expect((await t.jarvis.call(method, path, body, null)).status).toBe(401);
    });
    it(`${method} ${path} with a wrong token → 401 [T16; contract 9.4]`, async () => {
      expect((await t.jarvis.call(method, path, body, 'synthetic-wrong-token-0000000000000000000000000000')).status).toBe(401);
      expect((await t.jarvis.call(method, path, body, t.jarvis.token + 'x')).status).toBe(401);
    });
    for (const p of ['ana', 'priya'] as const) {
      it(`${method} ${path} with ${p}'s session cookie and no token → 401 [T16; contract 9.4 "A session cookie gives nothing on /jarvis-api"]`, async () => {
        const c = await t.as(p);
        const r = method === 'GET' ? await c.get(path) : await c.post(path, body);
        expect(r.status).toBe(401);
        expect(r.body).not.toContain('RFQ-0001');
      });
    }
  }

  it('the refused calls changed nothing: no acknowledgement, no extra task, refused posts still 0 [T16]', async () => {
    expect((await t.sqlAdmin('select count(*)::int as n from jarvis_tasks'))[0].n).toBe(5);
    expect((await t.sqlAdmin('select refused from jarvis_state'))[0].refused).toBe(0);
  });

  it('only the SHA-256 hash of the token is stored, never the token [contract 9.4; data model `service_tokens`]', async () => {
    const rows = await t.sqlAdmin('select * from service_tokens');
    expect(rows.length).toBe(1);
    expect(JSON.stringify(rows)).not.toContain(t.jarvis.token);
    expect(rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
    for (const p of ['ana', 'cara', 'priya'] as const) await expect(t.sqlAs(p, 'select * from service_tokens')).rejects.toBeTruthy();
    await expect(t.sqlOperator('select * from service_tokens')).rejects.toBeTruthy();
  });
});

describe('T16 what an event context holds', () => {
  let t: TestApp; let s: Story; let all: any[] = [];
  const REASON_MARK = 'SYN-REASON-MARK state the freight please';
  const MARKERS = [MSG_ANA, MSG_CARA, NOTE_ANA, NOTE_CARA, AGENDA_ANA, REASON_MARK, 'SYN-MSG', 'SYN-NOTE', 'SYN-AGENDA', 'SYN-CLOSE'];
  const collect = async () => { const e = (await events(t)).events; all.push(...e); for (const x of e) await ackEvent(t, x.seq); return e; };
  beforeAll(async () => {
    t = await createTestApp(); s = await playStory(t); // the worker never ran: every event is still to be read
    await reviewAndAsk(t, s.ana); await collect();
    await ok(correct(t, s.ana, s.c1.revisionId, REASON_MARK)); await caraR2(s.cara); await collect();
    await reviewAndAsk(t, s.ana);
    await openRoom(t, s, 'C');
    await ok(roomAct(s.ana, 'room.message.post', { body: MSG_ANA })); await ok(roomAct(s.cara, 'room.message.post', { body: MSG_CARA }));
    await ok(roomAct(s.ana, 'room.note.add', { body: NOTE_ANA })); await ok(roomAct(s.cara, 'room.note.add', { body: NOTE_CARA }));
    await ok(roomAct(s.ana, 'room.agenda.add', { body: AGENDA_ANA }));
    await ok(roomAct(s.cara, 'room.close', { reason: 'SYN-CLOSE discussion finished' }));
    for (let i = 0; i < 5; i++) if ((await collect()).length === 0) break;
  });
  afterAll(async () => { await t.close(); });

  it('the worker was handed events of the whole story, each with `seq`, `type` and a context of kind explain, quote, deadline or none [contract 9.4 `GET /jarvis-api/events`]', async () => {
    expect(all.length).toBeGreaterThan(8);
    for (const e of all) {
      expect(Object.keys(e).sort()).toEqual(['context', 'seq', 'type']);
      expect(['explain', 'quote', 'deadline', 'none']).toContain(e.context.kind);
      expect(Object.keys(e.context).sort()).toEqual(['cites', 'facts', 'kind']);
    }
    expect(all.map((e) => e.type)).toEqual(expect.arrayContaining(['jarvis.explain.requested', 'correction.requested', 'quote.revised', 'room.opened', 'room.message.posted', 'room.note.added', 'room.agenda.added', 'room.closed']));
  });

  for (const m of MARKERS) {
    it(`no event handed to the worker holds "${m}" (room message, agenda text, private note, close or correction reason) [T16; contract 9.4 "It never holds…"]`, async () => {
      expect(JSON.stringify(all)).not.toContain(m);
    });
  }

  it('no event holds a person\'s name, short name or user id [T16; contract 9.4 "names of people"]', async () => {
    const txt = JSON.stringify(all);
    for (const p of people) for (const v of [p.name, p.userId, p.membershipId]) expect(txt, v).not.toContain(v);
    for (const p of people) expect(txt).not.toMatch(new RegExp(`\\b${p.short}\\b`));
  });

  it('room, correction and other events have the context `none` with no citations and no facts [contract 9.2 "any other event: nothing"]', async () => {
    for (const e of all.filter((x) => /^(room\.|correction\.|comparison\.|clock\.|case\.|gap\.|participant\.|jarvis\.draft)/.test(x.type))) {
      expect(e.context, e.type).toEqual({ kind: 'none', cites: [], facts: {} });
    }
  });

  it('a `quote` context of C holds nothing of supplier B: no B citation, letter or figure (49.80, 120.00, 49750.20, 49870.20, 50.10, 150.00) [T16; contract 9.4 "anything of another supplier"]', async () => {
    const cs = all.filter((e) => e.context.kind === 'quote' && e.context.facts.letter === 'C');
    expect(cs.length).toBe(2);
    for (const e of cs) {
      const txt = JSON.stringify(e.context);
      for (const fig of ['49.80', '120.00', '49750.20', '49870.20', '49,870.20', '50.10', '150.00', 'B r', '"B"', 'Quillstone']) expect(txt, fig).not.toContain(fig);
      for (const c of e.context.cites) expect(c).toMatch(/^C r/);
    }
  });

  it('a `quote` context of B holds nothing of supplier C: no C citation, letter or figure (49.70, 49650.30, 140.00) [T16]', async () => {
    const bs = all.filter((e) => e.context.kind === 'quote' && e.context.facts.letter === 'B');
    expect(bs.length).toBe(2);
    for (const e of bs) {
      const txt = JSON.stringify(e.context);
      for (const fig of ['49.70', '49650.30', '140.00', 'C r', '"C"', 'Velmora']) expect(txt, fig).not.toContain(fig);
    }
  });

  it('an `explain` context cites exactly the snapshot\'s revisions and holds only supplier letters, figures, gaps and deadlines [contract 9.4]', async () => {
    const ex = all.filter((e) => e.context.kind === 'explain');
    expect(ex.map((e) => [...e.context.cites].sort())).toEqual([['B r1→r2', 'B r2', 'C r1'], ['B r1→r2', 'B r2', 'C r1→r2', 'C r2']]);
    for (const e of ex) for (const n of ['Quillstone', 'Velmora', 'Ardent', CASE_1]) expect(JSON.stringify(e.context)).not.toContain(n);
  });

  it('every amount in a context is a decimal string, never a number [contract 9 "handed to it as a decimal string"; data model]', async () => {
    for (const q of all.filter((e) => e.context.kind === 'explain').flatMap((e) => e.context.facts.quotes ?? [])) {
      for (const k of ['unitPrice', 'goodsTotal', 'freight', 'knownTotal']) if (q[k] !== null && q[k] !== undefined) expect(typeof q[k], k).toBe('string');
    }
  });
});

describe('T16 the worker program', () => {
  const dir = new URL('../../src/jarvis/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
  for (const f of files) {
    it(`src/jarvis/${f} imports nothing from the app outside src/jarvis/ and no database module (import lines only) [T16; design review 4.3 "JARVIS has no DB login"; job file Output]`, () => {
      const imports = readFileSync(new URL(f, dir), 'utf8').split('\n').filter((l) => /^\s*(import\b|export\b.*\bfrom\b)|\brequire\(|\bimport\(/.test(l));
      for (const l of imports) {
        const m = /from\s+['"]([^'"]+)['"]|(?:require|import)\(\s*['"]([^'"]+)['"]/.exec(l);
        const spec = m?.[1] ?? m?.[2];
        if (!spec) continue;
        if (spec.startsWith('.')) expect(spec, l).toMatch(/^\.\/[^/]+$/); // a sibling file of src/jarvis only
        expect(spec, l).not.toMatch(/(^|\/)(pg|postgres|pglite|@electric-sql|knex|drizzle|kysely|sequelize|typeorm|prisma|sqlite\d?|better-sqlite3)(\/|$)|\bdb\b|fastify/i);
      }
    });
  }
  it('the worker folder has its program files [job file Output "The worker `src/jarvis/`"]', () => { expect(files).toContain('worker.ts'); });
  it('postTask is exported for the refusal tests', () => { expect(typeof postTask).toBe('function'); });
});
