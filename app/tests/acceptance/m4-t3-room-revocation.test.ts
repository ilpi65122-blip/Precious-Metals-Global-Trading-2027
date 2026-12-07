// T3 revoked access, the room part (design review part 5.1 T3 (b) "B's org admin revokes Ben's membership: next request →
// 404", (c) "In an open room Ana revokes Cara as participant: next read or post → 404", (d) "Another member and the org
// admin cannot read the room (404)"; 4.1 "Revoke invitation or participant"; 4.4 `participant.revoked`; BLUEPRINT ch. 4;
// m4 job file Task 7, "A revoked participant loses the room only"; contract 8.1 `room.participant.revoke`, 8.2, 8.4).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { expectError, membershipVersion } from './helpers.js';
import { CASE_1, act, ok, caseVersion, expectOneOk, expectOneDenied, expectDbRefuses } from './m2-helpers.js';
import { text, ribbonOf, count, buyerCase } from './m3-helpers.js';
import { ROOM_TABLES, ROOM_URL, ROOM_API, DEAD_ID, MSG_ANA, MSG_CARA, NOTE_CARA, REVOKE_REASON, roomStory, roomAct, readRoom, expectNoWrite } from './m4-helpers.js';

describe('T3 (c) Ana revokes Cara as participant of the open room', () => {
  let t: TestApp; let s: Awaited<ReturnType<typeof roomStory>>; let ana = ''; let cara = ''; let vRevoke = 0;
  beforeAll(async () => {
    t = await createTestApp(); s = await roomStory(t, 'C');
    ana = t.personas.ana.userId; cara = t.personas.cara.userId;
    await ok(roomAct(s.cara, 'room.message.post', { body: MSG_CARA }));
    await ok(roomAct(s.cara, 'room.note.add', { body: NOTE_CARA }));
  });
  afterAll(async () => { await t.close(); });

  it('Cara trying to revoke Ana → 403, nothing written [T3 (c); contract 8.1 "the supplier participant on room.participant.revoke → 403"]', async () => {
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.cara, 'room.participant.revoke', { userId: ana, reason: REVOKE_REASON }), 403, undefined, 'forbidden'));
    expect((await readRoom(s.cara)).can.revokeParticipant).toBe(false);
  });

  it('without a reason → 422, nothing written [T3 (c); contract 8.1 Payload "reason 1–500"]', async () => {
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, 'room.participant.revoke', { userId: cara }), 422, undefined, 'invalid_input'));
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, 'room.participant.revoke', { userId: cara, reason: '' }), 422, undefined, 'invalid_input'));
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, 'room.participant.revoke', { userId: cara, reason: 'x'.repeat(501) }), 422, undefined, 'invalid_input'));
  });

  it('Ana revoking herself → 422 "You cannot revoke yourself", nothing written [T3 (c); contract 8.1]', async () => {
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, 'room.participant.revoke', { userId: ana, reason: REVOKE_REASON }), 422, 'You cannot revoke yourself', 'invalid_input'));
  });

  it('an unknown person, and Ben who is not a participant → 404 [contract 8.1 "unknown → 404"]', async () => {
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, 'room.participant.revoke', { userId: DEAD_ID, reason: REVOKE_REASON }), 404));
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, 'room.participant.revoke', { userId: t.personas.ben.userId, reason: REVOKE_REASON }), 404));
  });

  it('Ana revokes Cara with a reason → 200 `{ userId, status: "revoked" }`, one audit and one `participant.revoked` outbox event, case version + 1 [T3 (c); 4.4; contract 8.1]', async () => {
    const v = await caseVersion(t);
    const r = (await expectOneOk(t, () => roomAct(s.ana, 'room.participant.revoke', { userId: cara, reason: REVOKE_REASON }), 'room.participant.revoke', 'participant.revoked', 'ana')).json();
    expect(r.result).toMatchObject({ caseId: CASE_1, roomId: s.room.roomId, userId: cara, status: 'revoked' });
    vRevoke = v + 1;
    expect(r.caseVersion).toBe(vRevoke);
    expect(await t.sqlAdmin('select user_id, status, revoke_reason from room_participants order by user_id')).toEqual([
      { user_id: ana, status: 'active', revoke_reason: null }, { user_id: cara, status: 'revoked', revoke_reason: REVOKE_REASON },
    ]);
  });

  it('revoking her a second time → 409, nothing written [T3 (c); contract 8.1 "already revoked → 409"]', async () => {
    await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.ana, 'room.participant.revoke', { userId: cara, reason: REVOKE_REASON }), 409, undefined, 'invalid_state'));
  });

  it('Cara\'s next room read → 404 on the API and the page, with no room data [T3 (c) "next read … → 404"; job file Task 7]', async () => {
    expectError(await s.cara.get(ROOM_API), 404, 'not_found');
    const page = await s.cara.get(ROOM_URL);
    expect(page.status).toBe(404);
    for (const m of [MSG_CARA, NOTE_CARA, 'data-testid="thread"']) expect(page.body).not.toContain(m);
  });

  it('Cara\'s next post, agenda item, resolve, note, close and revoke → each 404, nothing written, one denied audit event each [T3 (c) "next … post → 404"; contract 8.1 "a revoked participant … → 404"]', async () => {
    const first = (await t.sqlAdmin('select id from room_agenda_items order by seq limit 1'))[0].id;
    for (const [action, payload] of [
      ['room.message.post', { body: MSG_CARA }], ['room.agenda.add', { body: 'synthetic item' }], ['room.agenda.resolve', { agendaItemId: first }],
      ['room.note.add', { body: NOTE_CARA }], ['room.close', { reason: 'synthetic reason' }], ['room.participant.revoke', { userId: ana, reason: REVOKE_REASON }],
    ] as const) {
      await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(s.cara, action, payload), 404));
    }
  });

  it('SQL as Cara: 0 rows in all five room tables, also her own note and message [T3 (c); contract 8.3 "active participant"]', async () => {
    for (const table of ROOM_TABLES) expect((await t.sqlAs('cara', `select count(*)::int as n from ${table}`))[0].n, table).toBe(0);
  });

  it('Cara\'s case page still shows her quote and says she is not a participant; no room link [job file "loses the room only"; contract 8.2, 8.4 `room-hidden`]', async () => {
    const r = await s.cara.get(`/cases/${CASE_1}`);
    expect(r.status).toBe(200);
    expect(text(r.body)).toContain('49.70');
    expect(text(r.body)).toContain('Selected for the discussion');
    expect(r.body).toContain('data-testid="room-hidden"');
    expect(r.body).not.toContain('data-testid="room-link"');
    expect(r.body).not.toContain(`href="${ROOM_URL}"`);
    expect((await s.cara.get(`/api/cases/${CASE_1}/quotes`)).json().quotes).toHaveLength(1);
  });

  it('Cara\'s own view of the case: `Discussion open`, responsible `—`, next action `none` [contract 8.2 "a person … who is not an active participant"]', async () => {
    expect((await s.cara.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Discussion open', responsible: '—', nextAction: 'none' });
  });

  it('the responsible becomes "Ana (A)" for the buyer and in the control tower [T3 (c); contract 8.2 "the active participants"]', async () => {
    expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Discussion open', responsible: 'Ana (A)', version: vRevoke });
    expect(ribbonOf((await s.ana.get(ROOM_URL)).body)).toContain('Discussion open · Ana (A) · Discuss; close with a reason');
    expect((await (await t.as('priya')).get('/api/tower/cases')).json().cases[0].responsible).toBe('Ana (A)');
  });

  it('Ana still reads the room: Cara is listed as `revoked` and cannot be revoked again; her message stays in the thread [4.2 history stays]', async () => {
    const { room, can } = await readRoom(s.ana);
    expect(room.participants.map((p: any) => [p.name, p.status, p.canBeRevoked])).toEqual([['Ana (A)', 'active', false], ['Cara (C)', 'revoked', false]]);
    expect(room.messages.map((m: any) => m.body)).toEqual([MSG_CARA]);
    expect(can.post).toBe(true);
    expect((await s.ana.get(ROOM_URL)).body).not.toContain(`/room/participants/${cara}/revoke`);
  });

  it('Ana can still post; Cara does not read that event [contract 8.1 "only active participants read them"]', async () => {
    await ok(roomAct(s.ana, 'room.message.post', { body: MSG_ANA }));
    const ev = (await s.cara.get(`/api/cases/${CASE_1}/events`)).json().events;
    expect(ev.filter((e: any) => e.type.startsWith('room.') && e.type !== 'room.opened')).toEqual([]);
    expect(ev.filter((e: any) => e.type === 'participant.revoked')).toEqual([]);
    expect(await t.sqlAs('cara', 'select type from outbox_events where room_id is not null')).toEqual([]);
  });

  it('revoked is final at database level: the participant row cannot go back to `active` or be deleted [data model `room_participants` "revoked is final"]', async () => {
    await expectDbRefuses(t, "update room_participants set status = 'active' where user_id = $1", [cara]);
    await expectDbRefuses(t, "update room_participants set status = 'active', revoked_at = null, revoke_reason = null where user_id = $1", [cara]);
    expect((await t.sqlAdmin('select status from room_participants where user_id = $1', [cara]))[0].status).toBe('revoked');
  });

  it('the reason is not in any outbox payload and not in the tower [4.4 `participant.revoked`: "none"; data model "payload never holds terms"]', async () => {
    expect(JSON.stringify(await t.sqlAdmin('select * from outbox_events'))).not.toContain(REVOKE_REASON);
    expect((await (await t.as('priya')).get('/api/tower/audit')).body).not.toContain(REVOKE_REASON);
  });
});

describe('T3 (b) and (d): the room with Quillstone Refining (B) selected, Ana and Ben the participants', () => {
  let t: TestApp; let s: Awaited<ReturnType<typeof roomStory>>;
  beforeAll(async () => {
    t = await createTestApp(); s = await roomStory(t, 'B');
    await ok(roomAct(s.ben, 'room.message.post', { body: MSG_CARA }));
    await ok(roomAct(s.ben, 'room.note.add', { body: NOTE_CARA }));
  });
  afterAll(async () => { await t.close(); });

  it('the participants are Ana and Ben; the case reads "Ana (A) and Ben (B)"; Ben reads the room and his own note [contract 8.1 Effect; 8.2]', async () => {
    expect((await buyerCase(s.ana)).case.responsible).toBe('Ana (A) and Ben (B)');
    const { room } = await readRoom(s.ben);
    expect(room).toMatchObject({ side: 'supplier', supplier: 'Quillstone Refining (B)', snapshot: null });
    expect(room.notes.map((n: any) => n.body)).toEqual([NOTE_CARA]);
    expect((await s.ben.get(`/api/cases/${CASE_1}`)).json().case.responsible).toBe('Ana (buyer) and Ben (you)');
  });

  for (const p of ['bo', 'bea'] as const) {
    it(`(d) ${p === 'bo' ? 'Bo, another member' : 'Bea, the organization admin'} of the selected organization cannot read the room: API 404, page 404, room action 404 [T3 (d); 4.1 "no implicit access"]`, async () => {
      const c = await t.as(p);
      expectError(await c.get(ROOM_API), 404, 'not_found');
      const page = await c.get(ROOM_URL);
      expect(page.status).toBe(404);
      expect(page.body).not.toContain(MSG_CARA);
      expect(page.body).not.toContain(NOTE_CARA);
      await expectNoWrite(t, () => expectOneDenied(t, () => roomAct(c, 'room.message.post', { body: 'synthetic' }), 404));
    });

    it(`(d) SQL as ${p}: 0 rows in all five room tables, also the private notes of the own organization [T3 (d); data model "people, not organizations"; \`app_in_room\`]`, async () => {
      for (const table of ROOM_TABLES) expect((await t.sqlAs(p, `select count(*)::int as n from ${table}`))[0].n, table).toBe(0);
      expect(await t.sqlAs(p, "select type from outbox_events where room_id is not null or private_org_id is not null")).toEqual([]);
    });
  }

  it('(d) Cara, not selected, cannot read this room either: 404 and 0 rows [T3 (d); T12]', async () => {
    expectError(await s.cara.get(ROOM_API), 404, 'not_found');
    expect((await s.cara.get(ROOM_URL)).status).toBe(404);
    for (const table of ROOM_TABLES) expect((await t.sqlAs('cara', `select count(*)::int as n from ${table}`))[0].n, table).toBe(0);
    expect((await s.cara.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Not selected');
  });

  it('(b) Bea revokes Ben\'s membership → Ben\'s next request is 404: room read, room page, case, post; nothing written by him [T3 (b); T22; contract 2.2 "revoked member"]', async () => {
    const bea = await t.as('bea');
    const mid = t.personas.ben.membershipId;
    await ok(act(bea, 'membership.revoke', { expectedVersion: await membershipVersion(t, mid), payload: { membershipId: mid, reason: 'synthetic: left the organization' } }));
    expectError(await s.ben.get(ROOM_API), 404, 'not_found');
    expect((await s.ben.get(ROOM_URL)).status).toBe(404);
    expectError(await s.ben.get(`/api/cases/${CASE_1}`), 404, 'not_found');
    const messages = await count(t, 'room_messages');
    expectError(await roomAct(s.ben, 'room.message.post', { body: 'synthetic' }), 404, 'not_found');
    expectError(await roomAct(s.ben, 'room.close', { reason: 'synthetic' }), 404, 'not_found');
    expect(await count(t, 'room_messages')).toBe(messages);
    expect((await t.sqlAdmin('select status from rooms'))[0].status).toBe('open');
  });

  it('(b) afterwards Ana\'s room lists Ben as "access_ended", not revocable again, and the ribbon names Ana alone [checker finding, first check; contract 8.3 `participants`]', async () => {
    const room = (await readRoom(s.ana)).room;
    expect(room.participants.find((p: any) => p.name === 'Ben (B)')).toMatchObject({ status: 'access_ended', canBeRevoked: false });
    const page = (await s.ana.get(ROOM_URL)).body;
    expect(text(page)).toContain('access ended by their organization');
    expect(page).not.toContain('/revoke"');
    expect((await s.ana.get(`/api/cases/${CASE_1}`)).json().case.responsible).toBe('Ana (A)');
  });

  it('(b) SQL as Ben after the revocation: 0 rows in all five room tables [T3 (b); `app_in_room` "case still visible"]', async () => {
    for (const table of ROOM_TABLES) expect((await t.sqlAs('ben', `select count(*)::int as n from ${table}`))[0].n, table).toBe(0);
  });

  it('(b) Ana still reads the room and can close it [T3 (b); contract 8.1 `room.close`]', async () => {
    expect((await readRoom(s.ana)).room.messages).toHaveLength(1);
    const r = await roomAct(s.ana, 'room.close', { reason: 'synthetic: supplier contact left' });
    expect(r.status, r.body).toBe(200);
  });
});
