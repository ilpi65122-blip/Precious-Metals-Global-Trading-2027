// Extra checks for m4 (design review 4.2 room states, 4.3 database rules "One room per RFQ", 4.4 room events; BLUEPRINT
// ch. 4 and 5; m4 job file Task 2 to 4 and 8, "Claude decides: room actions carry no version check … a one-time key";
// contract 2.3 idempotency, 8.1 transition table and payload limits, 8.2 `Closed`, 8.3, 8.4 pages and form routes; data
// model "m4 tables"). SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { expectError } from './helpers.js';
import { CASE_1, ORG, act, ok, playStory, caseVersion, auditCounts, expectOneOk, expectOneDenied, expectDbRefuses } from './m2-helpers.js';
import { text, ribbonOf, count, buyerCase } from './m3-helpers.js';
import { type Story, ROOM_URL, ROOM_API, DEAD_ID, MSG_ANA, MSG_CARA, NOTE_ANA, AGENDA_ANA, CLOSE_REASON, REVOKE_REASON, review, gapIds, sendOpen, roomStory, roomAct, readRoom, expectNoWrite, postPairs } from './m4-helpers.js';

const C = `/cases/${CASE_1}`;
const COPY_MESSAGE = `insert into room_messages select (jsonb_populate_record(null::room_messages, to_jsonb(m) || jsonb_build_object('id', gen_random_uuid(), 'seq', $1::int, 'author_user_id', $2::text, 'author_org_id', $3::text, 'body', 'synthetic: direct insert'))).* from (select * from room_messages order by seq limit 1) m`;
const COPY_NOTE = `insert into room_notes select (jsonb_populate_record(null::room_notes, to_jsonb(n) || jsonb_build_object('id', gen_random_uuid(), 'body', 'synthetic: direct insert'))).* from (select * from room_notes limit 1) n`;

// Its own block, before the shared room exists: on PostgreSQL every createTestApp() rebuilds the one test database.
describe('m4 extra: room.open and the case version', () => {
  it('`room.open` itself needs the case version: without `expectedVersion` → 422, with a stale one → 409 `stale_version` [contract 8.1 "case version, required"]', async () => {
    const t2 = await createTestApp();
    try {
      const s2 = await playStory(t2);
      const payload = { revisionId: s2.b2.revisionId, snapshotId: await review(t2, s2.ana), acknowledgedGaps: [] };
      await expectNoWrite(t2, () => expectOneDenied(t2, () => act(s2.ana, 'room.open', { caseId: CASE_1, payload }), 422, undefined, 'invalid_input'));
      await expectNoWrite(t2, () => expectOneDenied(t2, async () => act(s2.ana, 'room.open', { caseId: CASE_1, expectedVersion: (await caseVersion(t2)) - 1, payload }), 409, undefined, 'stale_version'));
      expect(await count(t2, 'rooms')).toBe(0);
    } finally { await t2.close(); }
  });
});

describe('m4 extra: room actions, versions, events, limits', () => {
  let t: TestApp; let s: Awaited<ReturnType<typeof roomStory>>;
  beforeAll(async () => { t = await createTestApp(); s = await roomStory(t, 'C'); });
  afterAll(async () => { await t.close(); });

  for (const [who, action, type, payload] of [
    ['ana', 'room.message.post', 'room.message.posted', { body: MSG_ANA }],
    ['cara', 'room.message.post', 'room.message.posted', { body: MSG_CARA }],
    ['ana', 'room.agenda.add', 'room.agenda.added', { body: AGENDA_ANA }],
    ['cara', 'room.note.add', 'room.note.added', { body: 'synthetic note' }],
    ['ana', 'room.note.add', 'room.note.added', { body: NOTE_ANA }],
  ] as const) {
    it(`${action} by ${who} needs no \`expectedVersion\`: 200, case version + 1, exactly one audit and one "${type}" outbox event with the room id [job file "no version check"; contract 8.1]`, async () => {
      const v = await caseVersion(t);
      const r = (await expectOneOk(t, () => roomAct(s[who], action, payload), action, type, who)).json();
      expect(r).toMatchObject({ ok: true, caseId: CASE_1, caseVersion: v + 1 });
      expect(r.result.roomId).toBe(s.room.roomId);
      expect(await caseVersion(t)).toBe(v + 1);
      const [o] = await t.sqlAdmin('select room_id, case_version from outbox_events order by seq desc limit 1');
      expect(o).toEqual({ room_id: s.room.roomId, case_version: v + 1 });
    });
  }

  it('a stale `expectedVersion` on a room action is not a conflict: two people write at once [job file "Room actions carry no version check"; contract 8.1 `expectedVersion` none]', async () => {
    const r = await roomAct(s.cara, 'room.message.post', { body: 'synthetic: written at the same time' }, { expectedVersion: 1 });
    expect(r.status, r.body).toBe(200);
  });

  it('the supplier\'s own version (its invitation version) does not move with room actions; the room read carries the case version [contract 6.2 supplier `version`; 8.3 `room.version`]', async () => {
    const before = (await s.cara.get(`/api/cases/${CASE_1}`)).json().case.version;
    await ok(roomAct(s.ana, 'room.message.post', { body: 'synthetic: one more' }));
    expect((await s.cara.get(`/api/cases/${CASE_1}`)).json().case.version).toBe(before);
    expect((await readRoom(s.cara)).room.version).toBe(await caseVersion(t));
  });

  it('idempotency on `room.message.post`: the same key twice → one message, the same answer, one audit and one outbox event [job file "a double click posts once"; contract 2.3, 8.1]', async () => {
    const messages = await count(t, 'room_messages');
    const body = { body: 'synthetic: double click' };
    const first = await roomAct(s.ana, 'room.message.post', body, { idempotencyKey: 'synthetic-m4-msg-1' });
    expect(first.status, first.body).toBe(200);
    const before = await auditCounts(t); const v = await caseVersion(t);
    const second = await roomAct(s.ana, 'room.message.post', body, { idempotencyKey: 'synthetic-m4-msg-1' });
    expect(second.status).toBe(200);
    expect(second.json()).toEqual(first.json());
    expect(await count(t, 'room_messages')).toBe(messages + 1);
    expect(await auditCounts(t)).toEqual(before);
    expect(await caseVersion(t)).toBe(v);
  });

  it('the same key with another text → 409 `idempotency_conflict`, no message; the same key by Cara is her own key [contract 2.3 "Scope: (actor, action, key)"]', async () => {
    const messages = await count(t, 'room_messages');
    await expectOneDenied(t, () => roomAct(s.ana, 'room.message.post', { body: 'synthetic: another text' }, { idempotencyKey: 'synthetic-m4-msg-1' }), 409, undefined, 'idempotency_conflict');
    expect(await count(t, 'room_messages')).toBe(messages);
    expect((await roomAct(s.cara, 'room.message.post', { body: 'synthetic: Cara with the same key' }, { idempotencyKey: 'synthetic-m4-msg-1' })).status).toBe(200);
    expect(await count(t, 'room_messages')).toBe(messages + 1);
  });

  for (const [action, max] of [['room.message.post', 2000], ['room.agenda.add', 200], ['room.note.add', 2000]] as const) {
    it(`${action}: an empty, missing or ${max + 1}-character body → 422, nothing written; exactly ${max} characters is accepted [contract 8.1 Payload "{ body } 1–${max}"]`, async () => {
      for (const payload of [{ body: '' }, {}, { body: 'x'.repeat(max + 1) }, { body: 7 }]) {
        await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, action, payload as any), 422, undefined, 'invalid_input'));
      }
      const r = await roomAct(s.ana, action, { body: 'y'.repeat(max) });
      expect(r.status, r.body).toBe(200);
    });
  }

  it('`room.agenda.resolve`: Cara resolves the item Ana added → `resolved`, `resolvedBy` Cara; twice → 409 "This agenda item is already resolved" [contract 8.1; 8.3 `agenda`]', async () => {
    const item = (await readRoom(s.ana)).room.agenda.find((a: any) => a.body === AGENDA_ANA);
    expect(item).toMatchObject({ source: 'participant', status: 'open', addedBy: 'Ana', resolvedBy: null });
    const r = (await expectOneOk(t, () => roomAct(s.cara, 'room.agenda.resolve', { agendaItemId: item.id }), 'room.agenda.resolve', 'room.agenda.resolved', 'cara')).json();
    expect(r.result).toMatchObject({ agendaItemId: item.id, status: 'resolved' });
    expect((await readRoom(s.ana)).room.agenda.find((a: any) => a.id === item.id)).toMatchObject({ status: 'resolved', resolvedBy: 'Cara' });
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.cara, 'room.agenda.resolve', { agendaItemId: item.id }), 409, 'This agenda item is already resolved', 'invalid_state'));
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, 'room.agenda.resolve', { agendaItemId: item.id }), 409, 'This agenda item is already resolved', 'invalid_state'));
  });

  it('`room.agenda.resolve` with an unknown id → 404; without an id → 422 [contract 8.1 "unknown id → 404"]', async () => {
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, 'room.agenda.resolve', { agendaItemId: DEAD_ID }), 404));
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, 'room.agenda.resolve', {}), 422, undefined, 'invalid_input'));
  });

  it('a carried gap can be resolved on the agenda; the gap row stays `acknowledged_into_room` and the quote\'s blank stays a blank [BLUEPRINT ch. 6 "never zero"; 4.2 gap states]', async () => {
    const gapItem = (await readRoom(s.ana)).room.agenda[0];
    await ok(roomAct(s.ana, 'room.agenda.resolve', { agendaItemId: gapItem.id }));
    expect((await t.sqlAdmin('select status from gaps')).map((g: any) => g.status)).toEqual(['acknowledged_into_room', 'acknowledged_into_room', 'acknowledged_into_room']);
    expect((await readRoom(s.ana)).room.selected).toMatchObject({ freight: null, knownTotal: null });
  });

  it('database: messages and notes are append-only (no UPDATE, no DELETE) [data model `room_messages`, `room_notes` "append-only"]', async () => {
    await expectDbRefuses(t, "update room_messages set body = 'changed'");
    await expectDbRefuses(t, 'delete from room_messages');
    await expectDbRefuses(t, "update room_notes set body = 'changed'");
    await expectDbRefuses(t, 'delete from room_notes');
    expect(await count(t, 'room_messages', "body = 'changed'")).toBe(0);
  });

  it('database: an agenda item can only be marked resolved, once: no new text, no un-resolve, no delete [data model `room_agenda_items`]', async () => {
    await expectDbRefuses(t, "update room_agenda_items set body = 'changed'");
    await expectDbRefuses(t, "update room_agenda_items set status = 'open' where status = 'resolved'");
    await expectDbRefuses(t, 'delete from room_agenda_items');
  });

  it('database: the selected revision of a room cannot change, and a room cannot be deleted [data model `rooms` "what was selected never changes … no delete"; 4.3]', async () => {
    await expectDbRefuses(t, 'update rooms set selected_revision_id = $1', [s.b2.revisionId]);
    await expectDbRefuses(t, 'update rooms set quote_id = $1', [s.b2.quoteId]);
    await expectDbRefuses(t, 'update rooms set supplier_org_id = $1', [ORG.B]);
    await expectDbRefuses(t, 'delete from rooms');
    expect((await t.sqlAdmin('select selected_revision_id from rooms'))[0].selected_revision_id).toBe(s.c1.revisionId);
  });

  it('database: an insert into `room_messages` by a non-participant (Ben) is refused, while the same insert by Ana is accepted [data model "A trigger … refuses a write unless … the writer is an active participant"]', async () => {
    // a copy of an existing message row with a new id, sequence number and author (so every other column is valid)
    const next = (await t.sqlAdmin('select coalesce(max(seq), 0)::int + 1 as n from room_messages'))[0].n;
    await t.sqlAdmin(COPY_MESSAGE, [next, t.personas.ana.userId, ORG.A]);
    await expectDbRefuses(t, COPY_MESSAGE, [next + 1, t.personas.ben.userId, ORG.B]);
    await expectDbRefuses(t, COPY_MESSAGE, [next + 1, t.personas.bea.userId, ORG.B]);
    expect(await count(t, 'room_messages', 'author_org_id = $1', [ORG.B])).toBe(0);
  });

  it('database: a participant must belong to one of the room\'s two organizations (Dev of D is refused) [data model `room_participants`]', async () => {
    // a copy of Cara's participant row for Dev (D), so every other column is valid
    await expectDbRefuses(t, `insert into room_participants select (jsonb_populate_record(null::room_participants, to_jsonb(p) || jsonb_build_object('user_id', $1::text, 'org_id', $2::text))).* from room_participants p where p.user_id = $3`, [t.personas.dev.userId, ORG.D, t.personas.cara.userId]);
    expect(await count(t, 'room_participants')).toBe(2);
  });
});

describe('m4 extra: closing the discussion', () => {
  let t: TestApp; let s: Awaited<ReturnType<typeof roomStory>>; let item = '';
  beforeAll(async () => {
    t = await createTestApp(); s = await roomStory(t, 'C');
    await ok(roomAct(s.ana, 'room.message.post', { body: MSG_ANA }));
    await ok(roomAct(s.cara, 'room.note.add', { body: 'synthetic note' }));
    item = (await readRoom(s.ana)).room.agenda[0].id;
  });
  afterAll(async () => { await t.close(); });

  it('`room.close` needs a reason: missing, empty or 501 characters → 422, the room stays open [job file Task 8; contract 8.1 "{ reason } 1–500, required"]', async () => {
    for (const payload of [{}, { reason: '' }, { reason: 'x'.repeat(501) }]) {
      await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.cara, 'room.close', payload), 422, undefined, 'invalid_input'));
    }
    expect((await readRoom(s.ana)).room.status).toBe('open');
  });

  it('Cara (either participant, alone) closes with a reason → `{ status: "Closed" }`, one audit and one `room.closed` outbox event, case version + 1 [job file "Either participant closes the discussion alone"; contract 8.1]', async () => {
    const v = await caseVersion(t);
    const r = (await expectOneOk(t, () => roomAct(s.cara, 'room.close', { reason: CLOSE_REASON }), 'room.close', 'room.closed', 'cara')).json();
    expect(r).toMatchObject({ caseId: CASE_1, caseVersion: v + 1 });
    expect(r.result).toMatchObject({ caseId: CASE_1, roomId: s.room.roomId, status: 'Closed' });
    expect(JSON.stringify(await t.sqlAdmin("select * from outbox_events where type = 'room.closed'"))).not.toContain(CLOSE_REASON);
  });

  it('the case is "Closed" with responsible `—` and next action `none` for the buyer, the selected supplier and the tower; Ben still reads "Not selected" [job file Task 8; contract 8.2 `Closed`]', async () => {
    expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Closed', responsible: '—', nextAction: 'none', deadline: null, gaps: 0 });
    expect(ribbonOf((await s.ana.get(C)).body)).toContain('PMGT-2027-001 · Closed · — · none');
    expect((await s.cara.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Closed', responsible: '—', nextAction: 'none' });
    expect((await s.ben.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Not selected');
    expect((await (await t.as('priya')).get('/api/tower/cases')).json().cases[0]).toMatchObject({ status: 'Closed', responsible: '—' });
  });

  it('the room stays readable for both participants, read-only: status `closed`, the reason, who closed it, the thread and agenda as they were [job file Task 8 "the room read-only"; contract 8.3]', async () => {
    for (const c of [s.ana, s.cara]) {
      const { room } = await readRoom(c);
      expect(room).toMatchObject({ status: 'closed', closeReason: CLOSE_REASON });
      expect(room.closedBy).toContain('Cara');
      expect(room.closedAt).toBe('D1 11:30');
      expect(room.messages.map((m: any) => m.body)).toEqual([MSG_ANA]);
      expect(room.agenda).toHaveLength(3);
      const page = (await c.get(ROOM_URL)).body;
      expect(page).toContain('data-testid="room-closed"');
      expect(page).toContain(MSG_ANA);
      expect(text(page)).toContain(CLOSE_REASON);
    }
    expect((await readRoom(s.cara)).room.notes.map((n: any) => n.body)).toEqual(['synthetic note']);
  });

  for (const [action, payload] of [
    ['room.message.post', () => ({ body: 'synthetic' })], ['room.agenda.add', () => ({ body: 'synthetic' })], ['room.agenda.resolve', () => ({ agendaItemId: item })],
    ['room.note.add', () => ({ body: 'synthetic' })], ['room.participant.revoke', () => ({ userId: t.personas.cara.userId, reason: REVOKE_REASON })], ['room.close', () => ({ reason: CLOSE_REASON })],
  ] as const) {
    it(`after the close, ${action} → 409 "Not possible: the case is Closed", nothing written [contract 8.1 "after room.close every room action → 409"]`, async () => {
      await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, action, payload()), 409, 'Not possible: the case is Closed', 'invalid_state'));
      if (action !== 'room.participant.revoke') await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.cara, action, payload()), 409, 'Not possible: the case is Closed', 'invalid_state'));
    });
  }

  it('after the close no new discussion can be opened on this case, and outsiders still get 404 [3.3 G-Uniqueness; decision D-1 "One … it closes the request"]', async () => {
    const r = await sendOpen(t, s.ana, { revisionId: s.b2.revisionId, snapshotId: s.room.snapshotId, acknowledgedGaps: [] });
    expect(r.status, r.body).toBe(409);
    expect(await count(t, 'rooms')).toBe(1);
    expectError(await s.ben.get(ROOM_API), 404, 'not_found');
    expectError(await roomAct(s.ben, 'room.message.post', { body: 'synthetic' }), 404, 'not_found');
  });

  it('database: a closed room cannot change: not reopened, no new reason, no new message, note, agenda item or resolve [data model `rooms` "a closed room never changes"; "refuses a write unless the room is open"]', async () => {
    await expectDbRefuses(t, "update rooms set status = 'open', closed_at = null, close_reason = null");
    await expectDbRefuses(t, "update rooms set close_reason = 'changed'");
    await expectDbRefuses(t, COPY_MESSAGE, [99, t.personas.ana.userId, ORG.A]);
    await expectDbRefuses(t, COPY_NOTE);
    expect(await count(t, 'room_messages')).toBe(1);
    expect(await count(t, 'room_notes')).toBe(1);
    await expectDbRefuses(t, "update room_agenda_items set status = 'resolved' where id = $1", [item]);
    expect((await t.sqlAdmin('select status, close_reason from rooms'))[0]).toEqual({ status: 'closed', close_reason: CLOSE_REASON });
  });
});

describe('m4 extra: the confirmation page and the form routes (contract 8.4)', () => {
  let t: TestApp; let s: Story; let snapshotId = ''; let gaps: string[] = [];
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); });
  afterAll(async () => { await t.close(); });
  const conf = (rev: string) => `${C}/discussion/new?revision=${rev}`;

  it('without a review the confirmation page says it cannot be opened now: `od-blocked`, no button, no tick box [job file "only from a current review"; contract 8.4 "If it cannot be opened now"]', async () => {
    const r = await s.ana.get(conf(s.c1.revisionId));
    expect(r.status).toBe(200);
    expect(r.body).toContain('data-testid="od-blocked"');
    expect(r.body).not.toContain('data-testid="od-submit"');
    expect(r.body).not.toContain('name="ack"');
    expect(r.body).not.toMatch(/<button[^>]*type="submit"[^>]*>\s*Open discussion/);
  });

  it('a form post without a review opens nothing: 303, no room [contract 8.4 "a refusal → 303 back with the reason, nothing saved"]', async () => {
    gaps = await gapIds(s.ana, 'C');
    await expectNoWrite(t, async () => {
      const r = await postPairs(t, s.ana, `${C}/discussion`, [['expectedVersion', String(await caseVersion(t))], ['revisionId', s.c1.revisionId], ...gaps.map((g) => ['ack', g] as [string, string])]);
      expect(r.status).toBe(303);
      expect(String(r.headers.location).split(/[?#]/)[0]).not.toBe(ROOM_URL);
    });
    expect(await count(t, 'rooms')).toBe(0);
  });

  it('after the review, for C r1: "Open discussion with Velmora Metals (C)?", "Snapshot S-1 · checked just now: current, valid, 3 gaps to acknowledge", three required tick boxes, the button "Open discussion as Ardent Vale Bullion (A)" [job file Task 2; design 3.4 "Step 5"; contract 8.4]', async () => {
    snapshotId = await review(t, s.ana);
    const r = await s.ana.get(conf(s.c1.revisionId));
    expect(r.status).toBe(200);
    const tx = text(r.body);
    expect(tx).toContain('Open discussion with Velmora Metals (C)?');
    expect(text(/data-testid="od-checked"[^>]*>([\s\S]*?)<\/p>/.exec(r.body)?.[1] ?? '').trim()).toBe('Snapshot S-1 · checked just now: current, valid, 3 gaps to acknowledge');
    const boxes = [...r.body.matchAll(/<input\b[^>]*name="ack"[^>]*>/g)].map((m) => m[0]);
    expect(boxes).toHaveLength(3);
    expect(boxes.every((b) => /type="checkbox"/.test(b) && /\brequired\b/.test(b))).toBe(true);
    expect(boxes.map((b) => /value="([^"]*)"/.exec(b)?.[1])).toEqual(gaps);
    expect(text(/<button[^>]*data-testid="od-submit"[^>]*>([\s\S]*?)<\/button>/.exec(r.body)?.[1] ?? '').trim()).toBe('Open discussion as Ardent Vale Bullion (A)');
    expect(r.body).not.toContain('data-testid="od-blocked"');
    expect(tx).toContain('GAP · not stated');
    expect(tx).toContain('cannot total (3 gaps)');
    expect(r.body).toContain(`name="snapshotId" value="${snapshotId}"`);
    expect(r.body).toMatch(/name="idempotencyKey" value="[^"]+"/);
  });

  it('for B r2, a quote without gaps: "Snapshot S-1 · checked just now: current, valid, no gaps" and no tick box [contract 8.4 "(or … no gaps)"]', async () => {
    const r = await s.ana.get(conf(s.b2.revisionId));
    expect(text(r.body)).toContain('Open discussion with Quillstone Refining (B)?');
    expect(text(/data-testid="od-checked"[^>]*>([\s\S]*?)<\/p>/.exec(r.body)?.[1] ?? '').trim()).toBe('Snapshot S-1 · checked just now: current, valid, no gaps');
    expect(r.body).not.toContain('name="ack"');
    expect(r.body).toContain('data-testid="od-submit"');
  });

  it('for a superseded revision (B r1) and an unknown revision the page offers no button (blocked, or 404) [T24; contract 8.4 "If it cannot be opened now … no button"; 8.1 check 3]', async () => {
    for (const rev of [s.b1.revisionId, DEAD_ID]) {
      const r = await s.ana.get(conf(rev));
      expect([200, 404]).toContain(r.status);
      expect(r.body).not.toContain('data-testid="od-submit"');
      if (r.status === 200) expect(r.body).toContain('data-testid="od-blocked"');
    }
  });

  it('the confirmation page is the buyer\'s only: Cara, Ben, Bo, Dev, Priya and signed out get 404 with no price [contract 8.4 "buyer only (others 404)"]', async () => {
    for (const p of ['cara', 'ben', 'bo', 'dev', 'priya'] as const) {
      const r = await (await t.as(p)).get(conf(s.c1.revisionId));
      expect(r.status, p).toBe(404);
      expect(r.body).not.toContain('49.70');
    }
    expect((await t.anonymous().get(conf(s.c1.revisionId))).status).toBe(404);
  });

  it('the form with only two of three ticks opens nothing: 303 back, and the page then shows "Acknowledge 1 open gap to continue" [job file Task 2 "Without all three ticks nothing opens"; contract 8.4]', async () => {
    let location = '';
    await expectNoWrite(t, async () => {
      const r = await postPairs(t, s.ana, `${C}/discussion`, [['expectedVersion', String(await caseVersion(t))], ['revisionId', s.c1.revisionId], ['snapshotId', snapshotId], ['ack', gaps[0]], ['ack', gaps[1]], ['idempotencyKey', 'synthetic-form-1']]);
      expect(r.status).toBe(303);
      location = String(r.headers.location);
    });
    expect(location.split(/[?#]/)[0]).not.toBe(ROOM_URL);
    expect(text((await s.ana.get(location)).body)).toContain('Acknowledge 1 open gap to continue');
    expect(await count(t, 'rooms')).toBe(0);
  });

  it('a supplier posting the form opens nothing [contract 8.1 "a supplier on room.open → 403"]', async () => {
    await expectNoWrite(t, async () => {
      const r = await postPairs(t, s.cara, `${C}/discussion`, [['expectedVersion', String(await caseVersion(t))], ['revisionId', s.c1.revisionId], ['snapshotId', snapshotId], ...gaps.map((g) => ['ack', g] as [string, string])]);
      expect(String(r.headers.location ?? '').split(/[?#]/)[0]).not.toBe(ROOM_URL);
      expect([303, 403, 404]).toContain(r.status);
    });
    expect(await count(t, 'rooms')).toBe(0);
  });

  it('the form with all three ticks → 303 to the room; posting it again with the same one-time key gives the same room, not a second one [job file Task 3, "a one-time key so a double click posts once"; contract 8.4]', async () => {
    const pairs: Array<[string, string]> = [['expectedVersion', String(await caseVersion(t))], ['revisionId', s.c1.revisionId], ['snapshotId', snapshotId], ...gaps.map((g) => ['ack', g] as [string, string]), ['idempotencyKey', 'synthetic-form-2']];
    const r = await postPairs(t, s.ana, `${C}/discussion`, pairs);
    expect([r.status, String(r.headers.location).split(/[?#]/)[0]], r.body).toEqual([303, ROOM_URL]);
    const again = await postPairs(t, s.ana, `${C}/discussion`, pairs);
    expect([again.status, String(again.headers.location).split(/[?#]/)[0]]).toEqual([303, ROOM_URL]);
    expect(await count(t, 'rooms')).toBe(1);
    expect(await count(t, 'audit_events', "action = 'room.open' and result = 'ok'")).toBe(1);
    expect((await readRoom(s.ana)).room.agenda).toHaveLength(3);
  });

  it('once the room exists the confirmation page offers nothing: blocked, "Another quote is already selected" [job file Task 7; contract 8.4]', async () => {
    const r = await s.ana.get(conf(s.b2.revisionId));
    expect(r.body).not.toContain('data-testid="od-submit"');
    if (r.status === 200) { expect(r.body).toContain('data-testid="od-blocked"'); expect(text(r.body)).toContain('Another quote is already selected'); }
    else expect([303, 409]).toContain(r.status);
  });

  it('the room form routes: message, agenda item, note → each 303 back to the room and one row saved; Cara\'s answer shows in Ana\'s thread [job file Task 4 and 5; contract 8.4]', async () => {
    const m = await s.ana.postForm(`${ROOM_URL}/messages`, { body: MSG_ANA, idempotencyKey: 'synthetic-form-3' });
    expect([m.status, String(m.headers.location).split(/[?#]/)[0]]).toEqual([303, ROOM_URL]);
    const dbl = await s.ana.postForm(`${ROOM_URL}/messages`, { body: MSG_ANA, idempotencyKey: 'synthetic-form-3' });
    expect(dbl.status).toBe(303);
    const a = await s.ana.postForm(`${ROOM_URL}/agenda`, { body: AGENDA_ANA });
    expect([a.status, String(a.headers.location).split(/[?#]/)[0]]).toEqual([303, ROOM_URL]);
    const n = await s.ana.postForm(`${ROOM_URL}/notes`, { body: NOTE_ANA });
    expect([n.status, String(n.headers.location).split(/[?#]/)[0]]).toEqual([303, ROOM_URL]);
    const c = await s.cara.postForm(`${ROOM_URL}/messages`, { body: MSG_CARA });
    expect(c.status).toBe(303);
    expect((await t.sqlAdmin('select body from room_messages order by seq')).map((r: any) => r.body)).toEqual([MSG_ANA, MSG_CARA]);
    expect(await count(t, 'room_agenda_items', 'body = $1', [AGENDA_ANA])).toBe(1);
    expect(await count(t, 'room_notes', 'body = $1 and org_id = $2', [NOTE_ANA, ORG.A])).toBe(1);
    const page = (await s.ana.get(ROOM_URL)).body;
    expect(page).toContain(MSG_CARA);
    expect((await s.cara.get(ROOM_URL)).body).not.toContain(NOTE_ANA);
  });

  it('the room form routes: an empty message → 303 back, nothing saved; Ben\'s form post → 404, nothing saved [contract 8.4 "each 303 back to the room"; 8.1 Denied]', async () => {
    await expectNoWrite(t, async () => {
      const r = await s.ana.postForm(`${ROOM_URL}/messages`, { body: '' });
      expect([r.status, String(r.headers.location).split(/[?#]/)[0]]).toEqual([303, ROOM_URL]);
    });
    await expectNoWrite(t, async () => { expect((await s.ben.postForm(`${ROOM_URL}/messages`, { body: 'synthetic' })).status).toBe(404); });
    await expectNoWrite(t, async () => { expect((await t.anonymous().postForm(`${ROOM_URL}/messages`, { body: 'synthetic' })).status).toBe(404); });
  });

  it('the room form routes: resolve an agenda item, revoke the participant, close → each 303 back to the room with its effect [job file Task 5, 7, 8; contract 8.4]', async () => {
    const first = (await readRoom(s.ana)).room.agenda[0].id;
    const r1 = await s.cara.postForm(`${ROOM_URL}/agenda/${first}/resolve`, {});
    expect([r1.status, String(r1.headers.location).split(/[?#]/)[0]]).toEqual([303, ROOM_URL]);
    expect((await t.sqlAdmin('select status from room_agenda_items where id = $1', [first]))[0].status).toBe('resolved');
    const noReason = await s.ana.postForm(`${ROOM_URL}/participants/${t.personas.cara.userId}/revoke`, { reason: '' });
    expect(noReason.status).toBe(303);
    expect(await count(t, 'room_participants', "status = 'revoked'")).toBe(0);
    const r2 = await s.ana.postForm(`${ROOM_URL}/participants/${t.personas.cara.userId}/revoke`, { reason: REVOKE_REASON });
    expect([r2.status, String(r2.headers.location).split(/[?#]/)[0]]).toEqual([303, ROOM_URL]);
    expect(await count(t, 'room_participants', "status = 'revoked'")).toBe(1);
    expect((await s.cara.get(ROOM_URL)).status).toBe(404);
    const r3 = await s.ana.postForm(`${ROOM_URL}/close`, { reason: CLOSE_REASON });
    expect([r3.status, String(r3.headers.location).split(/[?#]/)[0]]).toEqual([303, ROOM_URL]);
    expect((await t.sqlAdmin('select status, close_reason from rooms'))[0]).toEqual({ status: 'closed', close_reason: CLOSE_REASON });
    expect((await buyerCase(s.ana)).case.status).toBe('Closed');
  });
});
