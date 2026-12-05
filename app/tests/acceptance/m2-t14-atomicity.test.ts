// T14, the m2 rows: an injected failure in rfq.publish and in quote.submit leaves nothing written
// (design review part 5 T14; 3.1 "commit or nothing"; 4.3 "Audit + outbox atomic"; BLUEPRINT ch. 5 "Commit state, audit
// and outbox event together"; instruction Output T14; contract 2 "An unexpected error (500) writes nothing", 5 and 6.8
// fault points). quote.revise and the clock move with its sweep are added, since they write the most rows.
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { clockRow } from './helpers.js';
import { CASE_1, ORG, LOT, B_R1, C_R1, act, ok, openCase, publishLot, supplierAct, playStory, m2Snapshot, labelIso } from './m2-helpers.js';

/** Everything an m2 action may write: row counts of every table, case / invitation / quote versions and states, the clock. */
async function snapshot(t: TestApp): Promise<Record<string, any>> {
  return {
    ...(await m2Snapshot(t)),
    rfqs_rows: await t.sqlAdmin('select id, status, gross_g::text as g, published_at from rfqs order by id'),
    assignments: await t.sqlAdmin('select user_id, role, status from case_assignments order by user_id'),
    clock: (await t.sqlAdmin('select current_at, version from demo_clock')).map((r: any) => ({ at: new Date(r.current_at).toISOString(), v: r.version })),
  };
}

for (const point of ['after_change_before_outbox', 'after_change_before_audit'] as const) {
  describe(`T14 m2 atomicity with fault ${point}`, () => {
    it('rfq.publish fails with 500 and writes nothing: no request, invitation, supplier assignment, audit or outbox row; the case stays Draft v1; the retry succeeds [T14 publish]', async () => {
      const t = await createTestApp();
      try {
        const ana = await openCase(t);
        const before = await snapshot(t);
        t.faults.failOnce(point);
        const r = await act(ana, 'rfq.publish', { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, invitees: [ORG.B, ORG.C] } });
        expect(r.status).toBe(500);
        expect(Object.keys(r.json())).toEqual(['error']);
        expect(await snapshot(t)).toEqual(before);
        expect(before.rfqs).toBe(0);
        expect((await t.sqlAdmin('select count(*)::int as n from invitations'))[0].n).toBe(0);
        expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Draft', version: 1 });
        for (const p of ['ben', 'cara'] as const) expect((await (await t.as(p)).get('/api/cases')).json()).toEqual({ cases: [] });
        const again = await act(ana, 'rfq.publish', { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, invitees: [ORG.B, ORG.C] } });
        expect(again.status, again.body).toBe(200);
        expect(again.json().result.number).toBe('RFQ-0001');
        expect((await t.sqlAdmin('select count(*)::int as n from invitations'))[0].n).toBe(2);
      } finally { await t.close(); }
    });

    it('rfq.publish over a saved draft fails with 500: the draft and its ticks stay exactly as saved [T14 publish; contract 6.2 rfq.save]', async () => {
      const t = await createTestApp();
      try {
        const ana = await openCase(t);
        await ok(act(ana, 'rfq.save', { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, invitees: [ORG.B] } }));
        const before = await snapshot(t);
        t.faults.failOnce(point);
        const r = await act(ana, 'rfq.publish', { caseId: CASE_1, expectedVersion: 2, payload: { ...LOT, grossG: '2000.000', invitees: [ORG.B, ORG.C] } });
        expect(r.status).toBe(500);
        expect(await snapshot(t)).toEqual(before);
        const rfq = (await ana.get(`/api/cases/${CASE_1}/rfq`)).json();
        expect([rfq.rfq.status, rfq.rfq.grossG, rfq.draftInvitees]).toEqual(['draft', '1000.000', [ORG.B]]);
      } finally { await t.close(); }
    });

    it('quote.submit (three blanks) fails with 500 and writes nothing: no quote, revision, gap, audit or outbox row; invitation and case versions unchanged; the retry succeeds [T14 submit]', async () => {
      const t = await createTestApp();
      try {
        const { ana } = await publishLot(t);
        const cara = await t.as('cara');
        const before = await snapshot(t);
        t.faults.failOnce(point);
        const r = await supplierAct(cara, 'quote.submit', C_R1);
        expect(r.status).toBe(500);
        expect(Object.keys(r.json())).toEqual(['error']);
        expect(r.body).not.toContain('49.70');
        expect(await snapshot(t)).toEqual(before);
        expect([before.quotes, before.quote_revisions, before.gaps]).toEqual([0, 0, 0]);
        expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Request issued', version: 2, gaps: 0 });
        expect((await cara.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Invited to quote', version: 1 });
        const again = await supplierAct(cara, 'quote.submit', C_R1);
        expect(again.status, again.body).toBe(200);
        expect(again.json().result.revisionNo).toBe(1);
        expect((await t.sqlAdmin('select count(*)::int as n from gaps'))[0].n).toBe(3);
      } finally { await t.close(); }
    });

    it('quote.revise fails with 500: r1 stays current, its open gaps stay open, no r2 [T14; 4.2 gap "closed_by_revision" only with the revision]', async () => {
      const t = await createTestApp();
      try {
        await publishLot(t);
        const cara = await t.as('cara');
        await ok(supplierAct(cara, 'quote.submit', C_R1));
        const before = await snapshot(t);
        const gapsBefore = await t.sqlAdmin('select id, status from gaps order by id');
        t.faults.failOnce(point);
        const r = await supplierAct(cara, 'quote.revise', { ...C_R1, freight: '140.00', insurance: 'in freight', taxStatus: 'excluded' });
        expect(r.status).toBe(500);
        expect(await snapshot(t)).toEqual(before);
        expect(await t.sqlAdmin('select id, status from gaps order by id')).toEqual(gapsBefore);
        expect(gapsBefore.map((g: any) => g.status)).toEqual(['open', 'open', 'open']);
        expect((await t.sqlAdmin('select current_revision_no from quotes'))[0].current_revision_no).toBe(1);
      } finally { await t.close(); }
    });

    it('a clock move that would expire a quote fails with 500: the clock, the quote and the request are unchanged, no sweep event is written [T14; contract 6.4 "in the same transaction"]', async () => {
      const t = await createTestApp();
      try {
        await playStory(t);
        const priya = await t.as('priya');
        const before = await snapshot(t);
        const clk = await clockRow(t);
        const minutes = Math.round((Date.parse(labelIso('D2 12:00')) - new Date(clk.current_at).getTime()) / 60_000);
        t.faults.failOnce(point);
        const r = await act(priya, 'clock.advance', { expectedVersion: clk.version, payload: { minutes } });
        expect(r.status).toBe(500);
        expect(await snapshot(t)).toEqual(before);
        expect((await t.sqlAdmin('select status from quotes where supplier_org_id = $1', [ORG.C]))[0].status).toBe('under_review');
        expect((await t.sqlAdmin(`select count(*)::int as n from audit_events where action in ('quote.expire','rfq.expire')`))[0].n).toBe(0);
        expect((await priya.get('/api/clock')).json().label).toBe('D1 11:30');
        const again = await act(priya, 'clock.advance', { expectedVersion: clk.version, payload: { minutes } });
        expect(again.status, again.body).toBe(200);
        expect(again.json().result.expired).toBe(1);
      } finally { await t.close(); }
    });
  });
}

describe('T14 m2: a failed action does not use up its idempotency key', () => {
  it('quote.submit with a key fails with 500, then the same key and payload succeeds once [contract 2.3 "Only successful results are stored"]', async () => {
    const t = await createTestApp();
    try {
      await publishLot(t);
      const ben = await t.as('ben');
      t.faults.failOnce('after_change_before_outbox');
      const body = { caseId: CASE_1, expectedVersion: 1, payload: B_R1, idempotencyKey: 'synthetic-key-1' };
      expect((await act(ben, 'quote.submit', body)).status).toBe(500);
      expect((await t.sqlAdmin('select count(*)::int as n from idempotency_keys where key = $1', ['synthetic-key-1']))[0].n).toBe(0);
      const r = await act(ben, 'quote.submit', body);
      expect(r.status, r.body).toBe(200);
      expect((await t.sqlAdmin('select count(*)::int as n from quotes'))[0].n).toBe(1);
    } finally { await t.close(); }
  });
});
