// T14 atomicity: an injected failure after the change and before the outbox leaves nothing written
// (design review part 5 T14; 3.1 engine rule "commit or nothing"; 4.3 "Audit + outbox atomic";
// BLUEPRINT ch. 5 "Commit state, audit and outbox event together"; contract 2 "An unexpected error (500) writes nothing", 5 fault injection).
// SYNTHETIC DEMO: personas from contract section 1 only.
import { describe, it, expect } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, counts, caseRow, clockRow, anaOpensCase } from './helpers.js';

async function snapshot(t: TestApp) {
  return {
    counts: await counts(t),
    cases: await t.sqlAdmin('select id, status, version from cases order by id'),
    memberships: await t.sqlAdmin('select id, status, version, revoke_reason from memberships order by id'),
    clock: (await t.sqlAdmin('select current_at, version from demo_clock')).map((r: any) => ({ at: new Date(r.current_at).toISOString(), v: r.version })),
    counter: await t.sqlAdmin('select * from case_counters order by 1'),
  };
}

for (const point of ['after_change_before_outbox', 'after_change_before_audit'] as const) {
  describe(`T14 atomicity with fault ${point}`, () => {
    it(`case.open fails with 500 and writes nothing; the case number is not consumed (next open is ${CASE_1}) [T14; data model case_counters]`, async () => {
      const t = await createTestApp();
      try {
        const ana = await t.as('ana');
        const before = await snapshot(t);
        t.faults.failOnce(point);
        const r = await ana.post('/api/actions', { action: 'case.open', payload: {} });
        expect(r.status).toBe(500);
        expect(await snapshot(t)).toEqual(before);
        expect(await t.sqlAdmin('select * from case_assignments')).toEqual([]);
        const again = await ana.post('/api/actions', { action: 'case.open', payload: {} });
        expect(again.status).toBe(200);
        expect(again.json().caseId).toBe(CASE_1);
      } finally { await t.close(); }
    });

    it('case.cancel fails with 500 and writes nothing; case stays Draft v1, and the retry succeeds [T14]', async () => {
      const t = await createTestApp();
      try {
        await anaOpensCase(t);
        const ana = await t.as('ana');
        const before = await snapshot(t);
        t.faults.failOnce(point);
        const r = await ana.post('/api/actions', { action: 'case.cancel', caseId: CASE_1, expectedVersion: 1, payload: { reason: 'synthetic' } });
        expect(r.status).toBe(500);
        expect(await snapshot(t)).toEqual(before);
        const c = await caseRow(t, CASE_1);
        expect([c.status, c.version]).toEqual(['Draft', 1]);
        const again = await ana.post('/api/actions', { action: 'case.cancel', caseId: CASE_1, expectedVersion: 1, payload: { reason: 'synthetic' } });
        expect(again.status).toBe(200);
      } finally { await t.close(); }
    });

    it('membership.revoke fails with 500 and writes nothing; Ben stays active and can still sign in [T14; T22]', async () => {
      const t = await createTestApp();
      try {
        const bea = await t.as('bea');
        const before = await snapshot(t);
        t.faults.failOnce(point);
        const r = await bea.post('/api/actions', { action: 'membership.revoke', expectedVersion: 1, payload: { membershipId: t.personas.ben.membershipId, reason: 'synthetic' } });
        expect(r.status).toBe(500);
        expect(await snapshot(t)).toEqual(before);
        const ben = await t.as('ben');
        expect((await ben.get('/api/me')).status).toBe(200);
      } finally { await t.close(); }
    });

    it('clock.advance fails with 500 and writes nothing; clock stays D0 09:00, version unchanged [T14]', async () => {
      const t = await createTestApp();
      try {
        const priya = await t.as('priya');
        const before = await snapshot(t);
        const v = (await clockRow(t)).version;
        t.faults.failOnce(point);
        const r = await priya.post('/api/actions', { action: 'clock.advance', expectedVersion: v, payload: { hours: 24 } });
        expect(r.status).toBe(500);
        expect(await snapshot(t)).toEqual(before);
        expect((await priya.get('/api/clock')).json().label).toBe('D0 09:00');
      } finally { await t.close(); }
    });
  });
}

describe('T14 the 500 answer carries no data', () => {
  it('the error body is only the error object [contract 2.2]', async () => {
    const t = await createTestApp();
    try {
      const ana = await t.as('ana');
      t.faults.failOnce('after_change_before_outbox');
      const r = await ana.post('/api/actions', { action: 'case.open', payload: {} });
      expect(r.status).toBe(500);
      const body = r.json();
      expect(Object.keys(body)).toEqual(['error']);
      expect(body.error.status).toBe(500);
      expect(r.body).not.toContain(CASE_1);
    } finally { await t.close(); }
  });
});
