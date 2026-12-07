// T14, the m4 rows: an injected failure in `room.open`, `room.message.post` and `room.close` leaves nothing written: no
// room, participants, agenda, quote status change, message or case change (design review part 5.1 T14; 3.1 "commit or
// nothing"; 4.3 "Audit + outbox atomic" and the "Open discussion" transaction; BLUEPRINT ch. 5; m4 job file Output T14;
// contract 2 "An unexpected error (500) writes nothing", 5 fault points, 8.1).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, act, playStory, caseVersion } from './m2-helpers.js';
import { count, buyerCase } from './m3-helpers.js';
import { MSG_ANA, CLOSE_REASON, review, gapIds, sendOpen, roomStory, roomAct, readRoom, m4Snapshot } from './m4-helpers.js';

async function state(t: TestApp): Promise<Record<string, any>> {
  return {
    ...(await m4Snapshot(t)),
    assignments: await t.sqlAdmin('select user_id, role, status from case_assignments order by user_id'),
    caseRows: await t.sqlAdmin('select id, status, responsible_user_id, next_action, deadline, open_gaps, version from cases'),
  };
}

for (const point of ['after_change_before_outbox', 'after_change_before_audit'] as const) {
  describe(`T14 m4 atomicity with fault ${point}`, () => {
    it('room.open fails with 500 and writes nothing: no room, participant or agenda row, both quotes still `under_review`, gaps open, invitations and request unchanged, case still "Quotes under review"; the retry opens the room [T14; 4.3 transaction]', async () => {
      const t = await createTestApp();
      try {
        const s = await playStory(t);
        const snapshotId = await review(t, s.ana);
        const payload = { revisionId: s.c1.revisionId, snapshotId, acknowledgedGaps: await gapIds(s.ana, 'C') };
        const before = await state(t);
        t.faults.failOnce(point);
        const r = await sendOpen(t, s.ana, payload);
        expect(r.status).toBe(500);
        expect(Object.keys(r.json())).toEqual(['error']);
        expect(await state(t)).toEqual(before);
        for (const table of ['rooms', 'room_participants', 'room_agenda_items']) expect(await count(t, table), table).toBe(0);
        expect((await t.sqlAdmin('select status from quotes')).map((q: any) => q.status)).toEqual(['under_review', 'under_review']);
        expect((await t.sqlAdmin('select status from gaps')).map((g: any) => g.status)).toEqual(['open', 'open', 'open']);
        expect((await t.sqlAdmin('select status from rfqs'))[0].status).toBe('open');
        expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Quotes under review', responsible: 'Ana (A)', gaps: 3 });
        expect((await s.cara.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Quote under review');
        expect((await s.ben.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Quote under review');
        expect((await s.ana.get(`/api/cases/${CASE_1}/room`)).status).toBe(404);
        const again = await sendOpen(t, s.ana, payload);
        expect(again.status, again.body).toBe(200);
        expect(await count(t, 'rooms')).toBe(1);
      } finally { await t.close(); }
    });

    it('room.message.post fails with 500 and writes nothing: no message, audit or outbox row, case version unchanged; the retry posts message 1 [T14; contract 8.1 `room.message.post`]', async () => {
      const t = await createTestApp();
      try {
        const s = await roomStory(t, 'C');
        const before = await state(t);
        t.faults.failOnce(point);
        const r = await roomAct(s.cara, 'room.message.post', { body: MSG_ANA });
        expect(r.status).toBe(500);
        expect(r.body).not.toContain(MSG_ANA);
        expect(await state(t)).toEqual(before);
        expect(await count(t, 'room_messages')).toBe(0);
        expect((await readRoom(s.ana)).room.messages).toEqual([]);
        const again = await roomAct(s.cara, 'room.message.post', { body: MSG_ANA });
        expect(again.status, again.body).toBe(200);
        expect(again.json().result.seq).toBe(1);
        expect(await count(t, 'room_messages')).toBe(1);
      } finally { await t.close(); }
    });

    it('room.close fails with 500 and writes nothing: the room stays `open` without a reason, the case "Discussion open" with both responsible; the retry closes it [T14; contract 8.1 `room.close`]', async () => {
      const t = await createTestApp();
      try {
        const s = await roomStory(t, 'C');
        const before = await state(t);
        t.faults.failOnce(point);
        const r = await roomAct(s.ana, 'room.close', { reason: CLOSE_REASON });
        expect(r.status).toBe(500);
        expect(await state(t)).toEqual(before);
        expect((await t.sqlAdmin('select status, close_reason from rooms'))[0]).toEqual({ status: 'open', close_reason: null });
        expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Discussion open', responsible: 'Ana (A) and Cara (C)' });
        expect((await readRoom(s.cara)).can.post).toBe(true);
        const again = await roomAct(s.ana, 'room.close', { reason: CLOSE_REASON });
        expect(again.status, again.body).toBe(200);
        expect((await buyerCase(s.ana)).case.status).toBe('Closed');
      } finally { await t.close(); }
    });
  });
}

describe('T14 m4: a failed action does not use up its idempotency key', () => {
  it('room.open with a key fails with 500, then the same key and payload opens one room [contract 2.3 "Only successful results are stored"]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      const snapshotId = await review(t, s.ana);
      const body = { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { revisionId: s.b2.revisionId, snapshotId, acknowledgedGaps: [] }, idempotencyKey: 'synthetic-m4-key-1' };
      t.faults.failOnce('after_change_before_outbox');
      expect((await act(s.ana, 'room.open', body)).status).toBe(500);
      expect(await count(t, 'idempotency_keys', 'key = $1', ['synthetic-m4-key-1'])).toBe(0);
      const r = await act(s.ana, 'room.open', body);
      expect(r.status, r.body).toBe(200);
      expect(await count(t, 'rooms')).toBe(1);
    } finally { await t.close(); }
  });
});
