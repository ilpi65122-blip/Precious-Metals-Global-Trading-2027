// T4 duplicate room creation (design review part 5.1 T4; 3.3 G-Uniqueness "no room yet for this RFQ; idempotency key";
// 4.3 "One room per RFQ: rooms.rfq_id UNIQUE" and the "Open discussion" transaction steps 1 and 2; decision D-1;
// BLUEPRINT ch. 4; m4 job file Task 7, Output T4; contract 2.3 idempotency, 8.1 `room.open` check 1; data model `rooms`).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, act, playStory, caseVersion, auditCounts, expectOneDenied, expectDbRefuses } from './m2-helpers.js';
import { count } from './m3-helpers.js';
import { type Story, review, gapIds, sendOpen, readRoom, expectNoWrite } from './m4-helpers.js';

describe('T4 (a) two `room.open` requests (B r2 and C r1) at the same moment', () => {
  let t: TestApp; let s: Story; let snapshotId = ''; let gaps: string[] = []; let winner: any;
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); snapshotId = await review(t, s.ana); gaps = await gapIds(s.ana, 'C'); });
  afterAll(async () => { await t.close(); });

  // PGlite (npm test) has one connection, so the two requests run one after the other; the same test also runs on
  // PostgreSQL through `npm run test:pg` (run by the main session), where they truly race on the case row lock.
  it('exactly one succeeds, the other is 409, and count(*) FROM rooms = 1 [T4 (a); 3.3 G-Uniqueness; 4.3 "One room per RFQ"]', async () => {
    const v = await caseVersion(t);
    const before = await auditCounts(t);
    const [rb, rc] = await Promise.all([
      act(s.ana, 'room.open', { caseId: CASE_1, expectedVersion: v, payload: { revisionId: s.b2.revisionId, snapshotId, acknowledgedGaps: [] } }),
      act(s.ana, 'room.open', { caseId: CASE_1, expectedVersion: v, payload: { revisionId: s.c1.revisionId, snapshotId, acknowledgedGaps: gaps } }),
    ]);
    expect([rb.status, rc.status].sort(), rb.body + rc.body).toEqual([200, 409]);
    winner = (rb.status === 200 ? rb : rc).json().result;
    const loser = (rb.status === 200 ? rc : rb).json();
    expect(Object.keys(loser)).toEqual(['error']);
    expect(await count(t, 'rooms')).toBe(1);
    const [rfq] = await t.sqlAdmin('select id from rfqs');
    expect(await count(t, 'rooms', 'rfq_id = $1', [rfq.id])).toBe(1);
    expect((await t.sqlAdmin('select id from rooms'))[0].id).toBe(winner.roomId);
    expect(await caseVersion(t)).toBe(v + 1);
    const after = await auditCounts(t);
    expect(after.denied - before.denied).toBe(1);
    expect(await count(t, 'audit_events', "action = 'room.open' and result = 'ok'")).toBe(1);
  });

  it('only one quote is `selected`, the other is `not_selected`; two participants, one room in Ana\'s read [T4 (a); contract 8.1 Effect]', async () => {
    expect((await t.sqlAdmin('select status from quotes order by status')).map((q: any) => q.status)).toEqual(['not_selected', 'selected']);
    expect(await count(t, 'room_participants')).toBe(2);
    expect((await readRoom(s.ana)).room.id).toBe(winner.roomId);
  });

  for (const which of ['the other quote', 'the same quote'] as const) {
    it(`a second \`room.open\` with a fresh version on ${which} → 409 "Another quote is already selected", nothing written, one denied audit event [T4; 3.3 G-Uniqueness text; contract 8.1 check 1]`, async () => {
      const winnerIsC = winner.revisionId === s.c1.revisionId;
      const pickC = which === 'the same quote' ? winnerIsC : !winnerIsC;
      const payload = pickC ? { revisionId: s.c1.revisionId, snapshotId, acknowledgedGaps: gaps } : { revisionId: s.b2.revisionId, snapshotId, acknowledgedGaps: [] };
      await expectNoWrite(t, () => expectOneDenied(t, () => sendOpen(t, s.ana, payload), 409, 'Another quote is already selected', 'invalid_state'));
      expect(await count(t, 'rooms')).toBe(1);
    });
  }

  it('database: `rooms.rfq_id` is UNIQUE and a second row for the same request is refused [T4; 4.3 "rooms.rfq_id UNIQUE"; data model `rooms`]', async () => {
    const idx = await t.sqlAdmin("select indexdef from pg_indexes where schemaname = 'public' and tablename = 'rooms'");
    expect(idx.map((i: any) => i.indexdef).some((d: string) => /UNIQUE/i.test(d) && /\(rfq_id\)/.test(d)), JSON.stringify(idx)).toBe(true);
    await expectDbRefuses(t, `insert into rooms select (jsonb_populate_record(null::rooms, to_jsonb(r) || jsonb_build_object('id', gen_random_uuid()))).* from rooms r`);
    expect(await count(t, 'rooms')).toBe(1);
  });
});

describe('T4 (b) and (c): the idempotency key on `room.open`', () => {
  let t: TestApp; let s: Story; let body: any; let first: any;
  beforeAll(async () => {
    t = await createTestApp(); s = await playStory(t);
    const snapshotId = await review(t, s.ana);
    body = { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { revisionId: s.c1.revisionId, snapshotId, acknowledgedGaps: await gapIds(s.ana, 'C') }, idempotencyKey: 'synthetic-m4-open-1' };
  });
  afterAll(async () => { await t.close(); });

  it('the first request with a key opens the room [contract 2.3; 8.1 "An idempotency key works on every action"]', async () => {
    const r = await act(s.ana, 'room.open', body);
    expect(r.status, r.body).toBe(200);
    first = r.json();
    expect(await count(t, 'rooms')).toBe(1);
  });

  it('(b) the winner retried with the same key and payload → 200 with the same room id, no new audit or outbox event, case version unchanged [T4 (b); 4.3 transaction step 2]', async () => {
    const before = await auditCounts(t); const v = await caseVersion(t);
    const r = await act(s.ana, 'room.open', body);
    expect(r.status, r.body).toBe(200);
    expect(r.json().result.roomId).toBe(first.result.roomId);
    expect(r.json()).toEqual(first);
    expect(await auditCounts(t)).toEqual(before);
    expect(await caseVersion(t)).toBe(v);
    expect(await count(t, 'rooms')).toBe(1);
    expect(await count(t, 'room_agenda_items')).toBe(3);
  });

  it('(c) the same key with a different payload → 409 `idempotency_conflict`, one denied audit event, still one room [T4 (c); contract 2.3]', async () => {
    const other = { ...body, payload: { ...body.payload, revisionId: s.b2.revisionId, acknowledgedGaps: [] } };
    await expectNoWrite(t, () => expectOneDenied(t, () => act(s.ana, 'room.open', other), 409, undefined, 'idempotency_conflict'));
    expect(await count(t, 'rooms')).toBe(1);
  });

  it('the same payload without the key is a new request → 409 (stale version, or "Another quote is already selected" with the fresh one) [T4; contract 2 check order]', async () => {
    const { idempotencyKey, ...noKey } = body; void idempotencyKey;
    expect((await act(s.ana, 'room.open', noKey)).status).toBe(409);
    await expectOneDenied(t, () => sendOpen(t, s.ana, body.payload), 409, 'Another quote is already selected', 'invalid_state');
  });
});

describe('T4 (d) the same key twice at once', () => {
  it('one room, both answers are 200 and carry its id; one `room.open` audit event and one `room.opened` outbox event [T4 (d)]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      const snapshotId = await review(t, s.ana);
      const body = { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { revisionId: s.b2.revisionId, snapshotId, acknowledgedGaps: [] }, idempotencyKey: 'synthetic-m4-open-2' };
      // On PGlite the two run one after the other (the second is the stored answer); on PostgreSQL (`npm run test:pg`) they race.
      const [a, b] = await Promise.all([act(s.ana, 'room.open', body), act(s.ana, 'room.open', body)]);
      expect([a.status, b.status], a.body + b.body).toEqual([200, 200]);
      const [room] = await t.sqlAdmin('select id from rooms');
      expect(await count(t, 'rooms')).toBe(1);
      expect([a.json().result.roomId, b.json().result.roomId]).toEqual([room.id, room.id]);
      expect(await count(t, 'audit_events', "action = 'room.open' and result = 'ok'")).toBe(1);
      expect(await count(t, 'outbox_events', "type = 'room.opened'")).toBe(1);
    } finally { await t.close(); }
  });
});
