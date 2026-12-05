// T5 outsider and unassigned member isolation (design review part 5, T5; 4.1 permissions table;
// BLUEPRINT ch. 3 "deny by default" and ch. 5 "404 for hidden records"; contract 2.2, 3, 4; data model RLS).
// SYNTHETIC DEMO: personas from contract section 1 only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, expectError, anaOpensCase } from './helpers.js';

// Dev (outsider, D), Bo (B, no assignment), Ben (B, no assignment yet in m1).
// Bea (B admin, no assignment) and Cara (C) are added: 4.1 says an org admin sees a case "only with a case assignment".
const OUTSIDERS = ['dev', 'bo', 'ben', 'bea', 'cara'] as const;

describe('T5 isolation: people without an assignment see nothing of Ana\'s case', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
    expect(await anaOpensCase(t)).toBe(CASE_1);
  });
  afterAll(async () => { await t.close(); });

  it('sanity: Ana (the assigned buyer) does see the case, so the 404s below are not vacuous [contract 3]', async () => {
    const ana = await t.as('ana');
    expect((await ana.get('/api/cases')).json().cases.map((c: any) => c.id)).toEqual([CASE_1]);
    expect((await ana.get(`/api/cases/${CASE_1}`)).status).toBe(200);
    expect((await t.sqlAs('ana', 'select id from cases')).length).toBe(1);
  });

  for (const p of OUTSIDERS) {
    describe(`as ${p}`, () => {
      it(`${p}: GET /api/cases is an empty list ("No cases") [T5; contract 3]`, async () => {
        const c = await t.as(p);
        const r = await c.get('/api/cases');
        expect(r.status).toBe(200);
        expect(r.json()).toEqual({ cases: [] });
      });

      it(`${p}: the trade desk shows "No cases" and not the case id [T5; contract 4 /desk]`, async () => {
        const c = await t.as(p);
        const r = await c.get('/desk');
        expect(r.status).toBe(200);
        expect(r.body).toContain('No cases');
        expect(r.body).not.toContain(CASE_1);
      });

      it(`${p}: GET /api/cases/${CASE_1} is 404 with only the error object [T5; 4.1; contract 2.2]`, async () => {
        const c = await t.as(p);
        expectError(await c.get(`/api/cases/${CASE_1}`), 404, 'not_found');
      });

      it(`${p}: GET /api/cases/${CASE_1}/audit is 404 [T5; contract 3]`, async () => {
        const c = await t.as(p);
        expectError(await c.get(`/api/cases/${CASE_1}/audit`), 404, 'not_found');
      });

      it(`${p}: GET /api/cases/${CASE_1}/events is 404 [T5; contract 3]`, async () => {
        const c = await t.as(p);
        expectError(await c.get(`/api/cases/${CASE_1}/events`), 404, 'not_found');
      });

      it(`${p}: the HTML page /cases/${CASE_1} is 404 with no case data [T5; contract 4]`, async () => {
        const c = await t.as(p);
        const r = await c.get(`/cases/${CASE_1}`);
        expect(r.status).toBe(404);
        expect(r.body).not.toContain('Draft');
        expect(r.body).not.toContain('Publish request');
        expect(r.body).not.toContain('Ana (A)');
      });

      it(`${p}: a hidden case and a non-existent case give the same 404 answer (no existence oracle) [BLUEPRINT ch. 5]`, async () => {
        const c = await t.as(p);
        const hidden = await c.get(`/api/cases/${CASE_1}`);
        const missing = await c.get('/api/cases/PMGT-2027-999');
        expect(hidden.status).toBe(missing.status);
        expect(hidden.body).toBe(missing.body);
      });

      it(`${p}: RLS as ${p}'s organization returns 0 rows of the case in cases, case_assignments, audit_events, outbox_events [T5; data model RLS]`, async () => {
        expect(await t.sqlAs(p, 'select * from cases')).toEqual([]);
        expect(await t.sqlAs(p, 'select * from case_assignments where case_id = $1', [CASE_1])).toEqual([]);
        expect(await t.sqlAs(p, 'select * from audit_events where case_id = $1', [CASE_1])).toEqual([]);
        expect(await t.sqlAs(p, 'select * from outbox_events where case_id = $1', [CASE_1])).toEqual([]);
      });
    });
  }

  it('sanity: the case rows really exist for the owner role, so 0 rows above come from RLS [data model]', async () => {
    expect((await t.sqlAdmin('select * from case_assignments where case_id = $1', [CASE_1])).length).toBe(1);
    expect((await t.sqlAdmin('select * from audit_events where case_id = $1', [CASE_1])).length).toBeGreaterThanOrEqual(1);
    expect((await t.sqlAdmin('select * from outbox_events where case_id = $1', [CASE_1])).length).toBe(1);
  });

  it('a stale version on a case you cannot see is 404, not 409 (Dev cancels with a wrong version) [contract 2, check order]', async () => {
    const dev = await t.as('dev');
    expectError(await dev.post('/api/actions', { action: 'case.cancel', caseId: CASE_1, expectedVersion: 99, payload: {} }), 404, 'not_found');
  });

  it('signed out: /api/cases/:id and /cases/:id are 404 [contract 2.2 "not signed in"]', async () => {
    const anon = t.anonymous();
    expectError(await anon.get(`/api/cases/${CASE_1}`), 404, 'not_found');
    expectError(await anon.get('/api/cases'), 404, 'not_found');
    expect((await anon.get(`/cases/${CASE_1}`)).status).not.toBe(200);
  });
});
