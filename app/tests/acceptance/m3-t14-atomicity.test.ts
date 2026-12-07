// T14, the m3 rows: an injected failure in `comparison.snapshot` and in `correction.request` leaves nothing written
// (design review part 5.1 T14; 3.1 "commit or nothing"; 4.3 "Audit + outbox atomic"; BLUEPRINT ch. 5; m3 job file Output
// T14; contract 2 "An unexpected error (500) writes nothing", 5 fault points, 7.1). The answer to a correction
// (quote.revise from `correction_requested`) is added, since it writes the most rows.
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, C_FULL, act, ok, playStory, supplierAct, caseVersion } from './m2-helpers.js';
import { REASON, comparison, snap, correct, count, buyerCase, m3Snapshot } from './m3-helpers.js';

async function state(t: TestApp): Promise<Record<string, any>> {
  return { ...(await m3Snapshot(t)), assignments: await t.sqlAdmin('select user_id, role, status from case_assignments order by user_id') };
}

for (const point of ['after_change_before_outbox', 'after_change_before_audit'] as const) {
  describe(`T14 m3 atomicity with fault ${point}`, () => {
    it('comparison.snapshot fails with 500 and writes nothing: no snapshot, audit or outbox row, case version unchanged, `reviewed` still null; the retry gives S-1 [T14; contract 7.1 comparison.snapshot]', async () => {
      const t = await createTestApp();
      try {
        const s = await playStory(t);
        const before = await state(t);
        const v = await caseVersion(t);
        t.faults.failOnce(point);
        const r = await snap(t, s.ana);
        expect(r.status).toBe(500);
        expect(Object.keys(r.json())).toEqual(['error']);
        expect(await state(t)).toEqual(before);
        expect(before.comparison_snapshots).toEqual([]);
        expect(await caseVersion(t)).toBe(v);
        expect((await comparison(s.ana)).reviewed).toBeNull();
        const again = await snap(t, s.ana);
        expect(again.status, again.body).toBe(200);
        expect(again.json().result).toMatchObject({ label: 'S-1', created: true });
        expect(await count(t, 'comparison_snapshots')).toBe(1);
      } finally { await t.close(); }
    });

    it('comparison.snapshot of an already saved set fails with 500: still one snapshot, case version unchanged, no audit or outbox row [T14; contract 7.1 "Case version + 1 either way"]', async () => {
      const t = await createTestApp();
      try {
        const s = await playStory(t);
        await ok(snap(t, s.ana));
        const before = await state(t);
        t.faults.failOnce(point);
        expect((await snap(t, s.ana)).status).toBe(500);
        expect(await state(t)).toEqual(before);
        expect((await comparison(s.ana)).reviewed).toMatchObject({ label: 'S-1', current: true });
      } finally { await t.close(); }
    });

    it('correction.request fails with 500 and writes nothing: no correction row, quote still `under_review`, invitation and case versions unchanged, no audit or outbox row; Cara sees no reason; the retry succeeds [T14; contract 7.1 correction.request]', async () => {
      const t = await createTestApp();
      try {
        const s = await playStory(t);
        const before = await state(t);
        t.faults.failOnce(point);
        const r = await correct(t, s.ana, s.c1.revisionId, REASON);
        expect(r.status).toBe(500);
        expect(Object.keys(r.json())).toEqual(['error']);
        expect(r.body).not.toContain(REASON);
        expect(await state(t)).toEqual(before);
        expect(before.correction_requests).toEqual([]);
        expect((await t.sqlAdmin('select status from quotes where id = $1', [s.c1.quoteId]))[0].status).toBe('under_review');
        expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Quotes under review', responsible: 'Ana (A)', gaps: 3 });
        expect((await s.cara.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Quote under review', nextAction: 'Waiting for the buyer' });
        expect((await s.cara.get(`/cases/${CASE_1}`)).body).not.toContain(REASON);
        const again = await correct(t, s.ana, s.c1.revisionId, REASON);
        expect(again.status, again.body).toBe(200);
        expect(await count(t, 'correction_requests')).toBe(1);
      } finally { await t.close(); }
    });

    it('the answer to a correction (quote.revise) fails with 500: no r2, quote still `correction_requested`, the gaps of r1 still open, case still "Correction requested" [T14; contract 7.1 quote.revise (answer)]', async () => {
      const t = await createTestApp();
      try {
        const s = await playStory(t);
        await ok(correct(t, s.ana, s.c1.revisionId, REASON));
        const before = await state(t);
        t.faults.failOnce(point);
        expect((await supplierAct(s.cara, 'quote.revise', C_FULL)).status).toBe(500);
        expect(await state(t)).toEqual(before);
        expect((await t.sqlAdmin('select status, current_revision_no from quotes where id = $1', [s.c1.quoteId]))[0]).toEqual({ status: 'correction_requested', current_revision_no: 1 });
        expect(before.gapRows.map((g: any) => g.status)).toEqual(['open', 'open', 'open']);
        expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Correction requested', gaps: 3 });
        const again = await supplierAct(s.cara, 'quote.revise', C_FULL);
        expect(again.status, again.body).toBe(200);
        expect(again.json().result.revisionNo).toBe(2);
      } finally { await t.close(); }
    });
  });
}

describe('T14 m3: a failed action does not use up its idempotency key', () => {
  it('correction.request with a key fails with 500, then the same key and payload succeeds once [contract 2.3 "Only successful results are stored"]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      const body = { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { revisionId: s.c1.revisionId, reason: REASON }, idempotencyKey: 'synthetic-m3-key-1' };
      t.faults.failOnce('after_change_before_outbox');
      expect((await act(s.ana, 'correction.request', body)).status).toBe(500);
      expect(await count(t, 'idempotency_keys', 'key = $1', ['synthetic-m3-key-1'])).toBe(0);
      const r = await act(s.ana, 'correction.request', body);
      expect(r.status, r.body).toBe(200);
      expect(await count(t, 'correction_requests')).toBe(1);
    } finally { await t.close(); }
  });
});
