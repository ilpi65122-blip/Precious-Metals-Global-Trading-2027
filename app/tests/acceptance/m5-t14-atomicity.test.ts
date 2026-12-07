// T14, the m5 rows: an injected failure in `jarvis.explain.request`, `jarvis.draft.approve` and `jarvis.pause` leaves
// nothing written (design review part 5 T14; 3.1 "commit or nothing"; 4.3 "Audit + outbox atomic"; 3.4 "Approving creates
// the correction request through the engine (one transaction)"; m5 job file Output T14; contract 2 "An unexpected error
// (500) writes nothing", 5 fault points, 9.1 "in the same transaction").
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, ok } from './m2-helpers.js';
import { buyerCase } from './m3-helpers.js';
import { review } from './m4-helpers.js';
import { EDITED, jarvisStory, askedStory, explain, decideNow, jvAct, count, m5Snapshot, panel, events } from './m5-helpers.js';

async function state(t: TestApp): Promise<Record<string, any>> {
  return {
    ...(await m5Snapshot(t)),
    caseRows: await t.sqlAdmin('select id, status, responsible_user_id, next_action, open_gaps, version from cases'),
    outbox: await count(t, 'outbox_events'),
    idem: await count(t, 'idempotency_keys'),
  };
}

for (const point of ['after_change_before_outbox', 'after_change_before_audit'] as const) {
  describe(`T14 m5 atomicity with fault ${point}`, () => {
    it('jarvis.explain.request fails with 500 and writes nothing: no request row, audit or outbox event, case version unchanged; the retry asks once [T14; contract 9.1]', async () => {
      const t = await createTestApp();
      try {
        const s = await jarvisStory(t);
        const snapshotId = await review(t, s.ana);
        const before = await state(t);
        t.faults.failOnce(point);
        const r = await explain(t, s.ana, snapshotId, { idempotencyKey: 'syn-fault-ask' });
        expect(r.status).toBe(500);
        expect(Object.keys(r.json())).toEqual(['error']);
        expect(await state(t)).toEqual(before);
        expect(await count(t, 'jarvis_requests')).toBe(0);
        expect((await panel(s.ana)).ask).toMatchObject({ label: 'S-1', asked: null });
        expect((await events(t)).events.map((e: any) => e.type)).not.toContain('jarvis.explain.requested');
        const again = await explain(t, s.ana, snapshotId, { idempotencyKey: 'syn-fault-ask' });
        expect(again.status, again.body).toBe(200);
        expect(await count(t, 'jarvis_requests')).toBe(1);
      } finally { await t.close(); }
    });

    it('jarvis.draft.approve fails with 500 and writes nothing: the draft stays pending, no correction request, no preview, the quote still under review, the case unchanged; the retry approves once [T14; contract 9.1 "in the same transaction"]', async () => {
      const t = await createTestApp();
      try {
        const s = await askedStory(t);
        const before = await state(t);
        t.faults.failOnce(point);
        const r = await decideNow(t, s.ana, 'approve', s.draftId, EDITED);
        expect(r.status).toBe(500);
        expect(r.body).not.toContain(EDITED);
        expect(await state(t)).toEqual(before);
        expect((await t.sqlAdmin('select status, final_body, correction_id, decided_by from jarvis_drafts'))[0]).toEqual({ status: 'pending', final_body: null, correction_id: null, decided_by: null });
        expect([await count(t, 'correction_requests'), await count(t, 'notification_previews')]).toEqual([0, 0]);
        expect((await t.sqlAdmin('select status from quotes where id = $1', [s.c1.quoteId]))[0].status).toBe('under_review');
        expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Quotes under review', responsible: 'Ana (A)' });
        expect((await s.cara.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Quote under review');
        expect((await s.cara.get('/api/jarvis/queue')).json().previews).toEqual([]);
        const again = await ok(decideNow(t, s.ana, 'approve', s.draftId, EDITED));
        expect(again.result.draftStatus).toBe('approved');
        expect([await count(t, 'correction_requests'), await count(t, 'notification_previews')]).toEqual([1, 1]);
      } finally { await t.close(); }
    });

    it('jarvis.draft.reject fails with 500 and writes nothing: the draft stays pending; the retry rejects [T14; contract 9.1]', async () => {
      const t = await createTestApp();
      try {
        const s = await askedStory(t);
        const before = await state(t);
        t.faults.failOnce(point);
        expect((await decideNow(t, s.ana, 'reject', s.draftId)).status).toBe(500);
        expect(await state(t)).toEqual(before);
        expect((await ok(decideNow(t, s.ana, 'reject', s.draftId))).result.draftStatus).toBe('rejected');
      } finally { await t.close(); }
    });

    it('jarvis.pause fails with 500 and writes nothing: JARVIS is not paused, no audit or outbox event, the worker still gets its events; the retry pauses [T14; contract 9.1 `jarvis.pause`]', async () => {
      const t = await createTestApp();
      try {
        const priya = await t.as('priya');
        const before = await state(t);
        t.faults.failOnce(point);
        const r = await jvAct(priya, 'jarvis.pause');
        expect(r.status).toBe(500);
        expect(await state(t)).toEqual(before);
        expect((await t.sqlAdmin('select paused, paused_by from jarvis_state'))[0]).toEqual({ paused: false, paused_by: null });
        expect((await events(t)).paused).toBe(false);
        expect((await ok(jvAct(priya, 'jarvis.pause'))).result).toEqual({ paused: true });
        expect((await events(t)).paused).toBe(true);
      } finally { await t.close(); }
    });
  });
}
