// Extra checks for m1 (instruction.md "Working means" 2, 5, 6 and "Done when"; BLUEPRINT ch. 5 "404/409/422,
// retry keys bound to actor, action and payload hash, commit state, audit and outbox together"; design review 3.1, 4.3;
// contract 2, 2.2, 2.3; data model). SYNTHETIC DEMO: personas from contract section 1 only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, expectError, counts, caseRow, clockRow, lastAudit, lastOutbox, iso, anaOpensCase } from './helpers.js';

describe('optimistic version check (stale → 409, nothing written) [BLUEPRINT ch. 5; design review 4.3; contract 2.2]', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); await anaOpensCase(t); });
  afterAll(async () => { await t.close(); });

  it('Ana cancels with a stale version → 409 stale_version; case still Draft v1; one denied audit, no outbox', async () => {
    const ana = await t.as('ana');
    const before = await counts(t);
    expectError(await ana.post('/api/actions', { action: 'case.cancel', caseId: CASE_1, expectedVersion: 2, payload: {} }), 409, 'stale_version');
    const after = await counts(t);
    expect(after.outbox).toBe(before.outbox);
    expect(after.auditOk).toBe(before.auditOk);
    expect(after.auditDenied - before.auditDenied).toBe(1);
    const c = await caseRow(t, CASE_1);
    expect([c.status, c.version]).toEqual(['Draft', 1]);
  });

  it('Ana cancels without expectedVersion → 422 invalid_input [contract 2.2 "missing expectedVersion where required"]', async () => {
    const ana = await t.as('ana');
    expectError(await ana.post('/api/actions', { action: 'case.cancel', caseId: CASE_1, payload: {} }), 422, 'invalid_input');
    expect((await caseRow(t, CASE_1)).version).toBe(1);
  });

  it('Ana cancels with a reason over 500 characters → 422 [contract 2.1 reason ≤ 500]', async () => {
    const ana = await t.as('ana');
    expectError(await ana.post('/api/actions', { action: 'case.cancel', caseId: CASE_1, expectedVersion: 1, payload: { reason: 'x'.repeat(501) } }), 422, 'invalid_input');
  });

  it('Bea revokes Ben with a stale membership version → 409 stale_version, Ben still active', async () => {
    const bea = await t.as('bea');
    expectError(await bea.post('/api/actions', { action: 'membership.revoke', expectedVersion: 7, payload: { membershipId: t.personas.ben.membershipId, reason: 'synthetic' } }), 409, 'stale_version');
    const [m] = await t.sqlAdmin('select status from memberships where id = $1', [t.personas.ben.membershipId]);
    expect(m.status).toBe('active');
  });

  it('Priya advances the clock with a stale version → 409, clock unchanged', async () => {
    const priya = await t.as('priya');
    const v = (await clockRow(t)).version;
    expectError(await priya.post('/api/actions', { action: 'clock.advance', expectedVersion: v + 1, payload: { hours: 1 } }), 409, 'stale_version');
    expect((await clockRow(t)).version).toBe(v);
  });

  for (const hours of [0, 241, 1.5, '2', -1]) {
    it(`Priya advances the clock by hours = ${JSON.stringify(hours)} → 422 invalid_input, clock unchanged [contract 2.1 "hours: integer 1–240"]`, async () => {
      const priya = await t.as('priya');
      const v = (await clockRow(t)).version;
      expectError(await priya.post('/api/actions', { action: 'clock.advance', expectedVersion: v, payload: { hours } }), 422, 'invalid_input');
      expect((await clockRow(t)).version).toBe(v);
    });
  }
});

describe('idempotency [contract 2.3; BLUEPRINT ch. 5 "bind retry keys to actor, action and payload hash"]', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });

  it('same key + same payload (case.open) returns the stored result; no new case, audit or outbox row', async () => {
    const ana = await t.as('ana');
    const r1 = await ana.post('/api/actions', { action: 'case.open', payload: {}, idempotencyKey: 'synthetic-open-1' });
    expect(r1.status).toBe(200);
    expect(r1.json().caseId).toBe(CASE_1);
    const before = await counts(t);
    const r2 = await ana.post('/api/actions', { action: 'case.open', payload: {}, idempotencyKey: 'synthetic-open-1' });
    expect(r2.status).toBe(200);
    expect(r2.json()).toEqual(r1.json());
    const after = await counts(t);
    expect(after).toEqual(before);
  });

  it('same key + same payload (case.cancel) after success returns the stored 200, not 409 invalid_state; no new rows', async () => {
    const ana = await t.as('ana');
    const body = { action: 'case.cancel', caseId: CASE_1, expectedVersion: 1, payload: { reason: 'synthetic A' }, idempotencyKey: 'synthetic-cancel-1' };
    const r1 = await ana.post('/api/actions', body);
    expect(r1.status).toBe(200);
    const before = await counts(t);
    const r2 = await ana.post('/api/actions', body);
    expect(r2.status).toBe(200);
    expect(r2.json()).toEqual(r1.json());
    expect(await counts(t)).toEqual(before);
    expect((await caseRow(t, CASE_1)).version).toBe(2);
  });

  it('same key + different payload → 409 idempotency_conflict, audited as denied, no outbox', async () => {
    const ana = await t.as('ana');
    const before = await counts(t);
    const r = await ana.post('/api/actions', { action: 'case.cancel', caseId: CASE_1, expectedVersion: 1, payload: { reason: 'synthetic B' }, idempotencyKey: 'synthetic-cancel-1' });
    expectError(r, 409, 'idempotency_conflict');
    const after = await counts(t);
    expect(after.outbox).toBe(before.outbox);
    expect(after.auditDenied - before.auditDenied).toBe(1);
    expect((await lastAudit(t)).result).toBe('denied');
  });

  it('the key is scoped to actor and action: Priya using Ana\'s key gets her own result, not Ana\'s stored one', async () => {
    const priya = await t.as('priya');
    const v = (await clockRow(t)).version;
    const r = await priya.post('/api/actions', { action: 'clock.advance', expectedVersion: v, payload: { hours: 1 }, idempotencyKey: 'synthetic-open-1' });
    expect(r.status).toBe(200);
    expect(r.json().action).toBe('clock.advance');
  });
});

describe('audit is immutable [instruction Working means 5; design review 4.3; data model audit_events trigger]', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); await anaOpensCase(t); });
  afterAll(async () => { await t.close(); });

  it('UPDATE on audit_events fails even for the owner role', async () => {
    await expect(t.sqlAdmin(`update audit_events set result = 'denied'`)).rejects.toThrow();
    const rows = await t.sqlAdmin(`select result from audit_events where action = 'case.open'`);
    expect(rows.every((r: any) => r.result === 'ok')).toBe(true);
  });

  it('DELETE on audit_events fails even for the owner role', async () => {
    const n = (await counts(t)).audit;
    await expect(t.sqlAdmin('delete from audit_events')).rejects.toThrow();
    expect((await counts(t)).audit).toBe(n);
  });

  it('the app reader role (pmgt_app) cannot write business tables at all [data model roles]', async () => {
    await expect(t.sqlAs('ana', `update cases set status = 'Cancelled'`)).rejects.toThrow();
    await expect(t.sqlAs('ana', `insert into outbox_events (type) values ('x')`)).rejects.toThrow();
    await expect(t.sqlAs('ana', 'delete from case_assignments')).rejects.toThrow();
    expect((await caseRow(t, CASE_1)).status).toBe('Draft');
  });
});

describe('operator (Priya) sees metadata only [design review 4.3 "Operator metadata only", T20; data model views; 4.1]', () => {
  let t: TestApp;
  const REASON = 'SYNTH-SECRET-REASON-7781';
  beforeAll(async () => {
    t = await createTestApp();
    await anaOpensCase(t);
    const ana = await t.as('ana');
    await ana.post('/api/actions', { action: 'case.open', payload: {} });
    expect((await ana.post('/api/actions', { action: 'case.cancel', caseId: 'PMGT-2027-002', expectedVersion: 1, payload: { reason: REASON } })).status).toBe(200);
    const bea = await t.as('bea');
    expect((await bea.post('/api/actions', { action: 'membership.revoke', expectedVersion: 1, payload: { membershipId: t.personas.bo.membershipId, reason: REASON } })).status).toBe(200);
  });
  afterAll(async () => { await t.close(); });

  for (const table of ['cases', 'audit_events', 'memberships', 'case_assignments', 'outbox_events', 'users', 'organizations', 'idempotency_keys', 'platform_grants']) {
    it(`pmgt_operator SELECT on ${table} is refused (permission denied)`, async () => {
      await expect(t.sqlOperator(`select * from ${table}`)).rejects.toThrow(/permission denied/i);
    });
  }

  it('pmgt_operator can read case_metadata and audit_metadata', async () => {
    expect((await t.sqlOperator('select * from case_metadata')).length).toBe(2);
    expect((await t.sqlOperator('select * from audit_metadata')).length).toBeGreaterThanOrEqual(3);
  });

  it('the views expose no reasons, before/after, payload or terms columns, and no reason text', async () => {
    for (const v of ['case_metadata', 'audit_metadata']) {
      const cols = await t.sqlAdmin(`select column_name from information_schema.columns where table_schema = 'public' and table_name = $1`, [v]);
      const names = cols.map((c: any) => c.column_name);
      expect(names.length).toBeGreaterThan(0);
      for (const n of names) expect(n, `${v}.${n}`).not.toMatch(/reason|before|after|payload|note|term|price|message/i);
      const rows = await t.sqlOperator(`select * from ${v}`);
      expect(JSON.stringify(rows)).not.toContain(REASON);
    }
  });

  it('the control tower pages and APIs never show the reason text [contract 3 tower routes]', async () => {
    const priya = await t.as('priya');
    for (const url of ['/tower', '/tower/audit', '/api/tower/cases', '/api/tower/audit']) {
      const r = await priya.get(url);
      expect(r.status, url).toBe(200);
      expect(r.body, url).not.toContain(REASON);
    }
    expect((await priya.get('/tower')).body).toContain('No prices, terms, notes or messages here.');
  });

  it('Priya has no case access through the case routes (no assignment → 404) [4.1 operator: metadata only]', async () => {
    const priya = await t.as('priya');
    expectError(await priya.get(`/api/cases/${CASE_1}`), 404, 'not_found');
    expect((await priya.get('/api/cases')).json()).toEqual({ cases: [] });
  });
});

describe('audit and outbox per action [instruction Working means 5; contract 2]', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });

  it('case.open: exactly one ok audit (who, action, after) and one outbox case.opened with case_version 1', async () => {
    const before = await counts(t);
    await anaOpensCase(t);
    const after = await counts(t);
    expect(after.auditOk - before.auditOk).toBe(1);
    expect(after.outbox - before.outbox).toBe(1);
    const a = await lastAudit(t);
    expect(a).toMatchObject({ action: 'case.open', result: 'ok', case_id: CASE_1, case_version: 1, actor_user_id: t.personas.ana.userId, actor_org_id: t.personas.ana.orgId });
    expect(a.after).not.toBeNull();
    expect(await lastOutbox(t)).toMatchObject({ type: 'case.opened', case_id: CASE_1, case_version: 1 });
  });

  it('case.cancel: one ok audit with before/after and reason, one outbox case.cancelled with case_version 2', async () => {
    const ana = await t.as('ana');
    const before = await counts(t);
    expect((await ana.post('/api/actions', { action: 'case.cancel', caseId: CASE_1, expectedVersion: 1, payload: { reason: 'synthetic reason' } })).status).toBe(200);
    const after = await counts(t);
    expect(after.auditOk - before.auditOk).toBe(1);
    expect(after.outbox - before.outbox).toBe(1);
    const a = await lastAudit(t);
    expect(a).toMatchObject({ action: 'case.cancel', result: 'ok', case_version: 2, reason_text: 'synthetic reason' });
    expect(a.before).not.toBeNull();
    expect(a.after).not.toBeNull();
    expect(await lastOutbox(t)).toMatchObject({ type: 'case.cancelled', case_id: CASE_1, case_version: 2 });
  });

  it('outbox payloads hold no reason text [data model "payload never holds terms"]', async () => {
    const rows = await t.sqlAdmin('select payload from outbox_events');
    expect(JSON.stringify(rows)).not.toContain('synthetic reason');
  });

  it('clock.advance: one ok audit and one outbox clock.advanced with empty case and case version', async () => {
    const priya = await t.as('priya');
    const before = await counts(t);
    const v = (await clockRow(t)).version;
    expect((await priya.post('/api/actions', { action: 'clock.advance', expectedVersion: v, payload: { hours: 2 } })).status).toBe(200);
    const after = await counts(t);
    expect(after.auditOk - before.auditOk).toBe(1);
    expect(after.outbox - before.outbox).toBe(1);
    expect(await lastAudit(t)).toMatchObject({ action: 'clock.advance', case_id: null, case_version: null });
    expect(await lastOutbox(t)).toMatchObject({ type: 'clock.advanced', case_id: null, case_version: null });
  });
});

describe('decimal rule and demo clock [instruction Working means 6; data model "Decimal units", "Time"]', () => {
  it('no column in the schema is real or double precision', async () => {
    const t = await createTestApp();
    try {
      const rows = await t.sqlAdmin(`select table_name, column_name, data_type from information_schema.columns
        where table_schema = 'public' and data_type in ('real', 'double precision')`);
      expect(rows).toEqual([]);
    } finally { await t.close(); }
  });

  it('after clock.advance of 24 h, a new case and its audit and outbox rows are stamped D1 09:00 (now_demo())', async () => {
    const t = await createTestApp();
    try {
      const priya = await t.as('priya');
      expect((await priya.post('/api/actions', { action: 'clock.advance', expectedVersion: (await clockRow(t)).version, payload: { hours: 24 } })).status).toBe(200);
      const D1 = '2027-01-05T09:00:00.000Z';
      expect(iso((await clockRow(t)).current_at)).toBe(D1);
      const [now] = await t.sqlAdmin('select now_demo() as n');
      expect(iso(now.n)).toBe(D1);
      // the clock.advance itself is stamped with the clock value at its own transaction (D0 09:00 or D1 09:00)
      await anaOpensCase(t);
      const c = await caseRow(t, CASE_1);
      expect(iso(c.created_at)).toBe(D1);
      expect(iso(c.next_action_changed_at)).toBe(D1);
      const a = await lastAudit(t);
      expect(a.action).toBe('case.open');
      expect(iso(a.at)).toBe(D1);
      const o = await lastOutbox(t);
      expect(iso(o.created_at)).toBe(D1);
      const audit = (await (await t.as('ana')).get(`/api/cases/${CASE_1}/audit`)).json().events;
      expect(audit.length).toBeGreaterThanOrEqual(1);
      expect(iso(audit[audit.length - 1].at)).toBe(D1);
      // header shows the demo clock
      expect((await (await t.as('ana')).get('/desk')).body).toContain('D1 09:00');
    } finally { await t.close(); }
  });

  it('a denied action is also stamped with the demo clock', async () => {
    const t = await createTestApp();
    try {
      const dev = await t.as('dev');
      await dev.post('/api/actions', { action: 'case.open', payload: {} });
      const a = await lastAudit(t);
      expect(a.result).toBe('denied');
      expect(iso(a.at)).toBe('2027-01-04T09:00:00.000Z');
    } finally { await t.close(); }
  });
});

describe('Done when: no route or module outside the engine writes business tables [instruction Working means 2; design review 3.1 engine rule]', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const srcDir = join(here, '..', '..', 'src');
  const BUSINESS = ['organizations', 'users', 'memberships', 'platform_grants', 'cases', 'case_counters', 'case_assignments', 'audit_events', 'outbox_events', 'idempotency_keys', 'demo_clock'];
  const T = `(?:public\\.)?"?(?:${BUSINESS.join('|')})"?\\b`;
  const WRITE = new RegExp(`\\b(?:insert\\s+into\\s+${T}|update\\s+${T}\\s+set\\b|delete\\s+from\\s+${T}|truncate\\s+(?:table\\s+)?${T})`, 'gi');

  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
    });
  }

  it('static scan of app/src/**/*.ts (except src/engine/) finds no INSERT/UPDATE/DELETE on business tables', () => {
    const files = walk(srcDir).filter((f) => !relative(srcDir, f).startsWith('engine'));
    expect(files.length).toBeGreaterThan(0);
    const hits: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(WRITE)) hits.push(`${relative(srcDir, f)}: ${m[0]}`);
    }
    expect(hits).toEqual([]);
  });
});
