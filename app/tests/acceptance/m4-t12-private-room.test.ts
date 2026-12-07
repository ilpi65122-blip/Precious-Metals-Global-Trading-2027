// T12 private notes and participant-only room (design review part 5.1 T12, T20 "operator sees metadata only"; 4.1 rows
// "Room thread: participant … no implicit access … 404" and "Private notes: own org's participants"; BLUEPRINT ch. 4 and
// 6; m4 job file Task 4, 5, 6; contract 8.1 "texts never appear in an audit event or an outbox payload", 8.3 reads and
// row-level security; data model "m4 tables"). SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { ALL_PERSONAS, type Persona, expectError } from './helpers.js';
import { CASE_1, ORG, ok } from './m2-helpers.js';
import { text, count } from './m3-helpers.js';
import { ROOM_TABLES, ROOM_URL, ROOM_API, MSG_ANA, MSG_CARA, NOTE_ANA, NOTE_CARA, AGENDA_ANA, roomStory, roomAct, readRoom, auditAndOutboxText } from './m4-helpers.js';

const MARKERS = [MSG_ANA, MSG_CARA, NOTE_ANA, NOTE_CARA, AGENDA_ANA];
const OUTSIDERS: Persona[] = ALL_PERSONAS.filter((p) => p !== 'ana' && p !== 'cara');

describe('T12 the room of Ana (A) and Cara (C), with a message, an agenda item and a private note from each side', () => {
  let t: TestApp; let s: Awaited<ReturnType<typeof roomStory>>;
  beforeAll(async () => {
    t = await createTestApp(); s = await roomStory(t, 'C');
    await ok(roomAct(s.ana, 'room.message.post', { body: MSG_ANA }));
    await ok(roomAct(s.ana, 'room.agenda.add', { body: AGENDA_ANA }));
    await ok(roomAct(s.ana, 'room.note.add', { body: NOTE_ANA }));
    await ok(roomAct(s.cara, 'room.message.post', { body: MSG_CARA }));
    await ok(roomAct(s.cara, 'room.note.add', { body: NOTE_CARA }));
  });
  afterAll(async () => { await t.close(); });

  it('both participants read the same thread and agenda: two messages with author and `mine`, four agenda items [job file Task 5; contract 8.3]', async () => {
    const a = (await readRoom(s.ana)).room; const c = (await readRoom(s.cara)).room;
    expect(a.messages.map((m: any) => [m.seq, m.author, m.mine, m.body])).toEqual([[1, 'Ana (A)', true, MSG_ANA], [2, 'Cara (C)', false, MSG_CARA]]);
    expect(c.messages.map((m: any) => [m.seq, m.author, m.mine, m.body])).toEqual([[1, 'Ana (A)', false, MSG_ANA], [2, 'Cara (C)', true, MSG_CARA]]);
    expect(a.agenda.map((x: any) => x.body)).toEqual(c.agenda.map((x: any) => x.body));
    expect(a.agenda[3]).toMatchObject({ seq: 4, body: AGENDA_ANA, source: 'participant', status: 'open' });
    expect(c.side).toBe('supplier');
  });

  it('Ana\'s room read holds her note and never Cara\'s [T12; 4.1 "Private notes"; contract 8.3 `notes`]', async () => {
    const r = await s.ana.get(ROOM_API);
    expect(r.json().room.notes.map((n: any) => n.body)).toEqual([NOTE_ANA]);
    expect(r.body).not.toContain(NOTE_CARA);
  });

  it('Cara\'s room read holds her note and never Ana\'s [T12; job file Task 5 "without Ana\'s private note"]', async () => {
    const r = await s.cara.get(ROOM_API);
    expect(r.json().room.notes.map((n: any) => n.body)).toEqual([NOTE_CARA]);
    expect(r.body).not.toContain(NOTE_ANA);
  });

  it('the room pages: each side sees its own note in the notes part, never the other side\'s; both see both messages [T12; contract 8.4 markers]', async () => {
    const a = (await s.ana.get(ROOM_URL)).body; const c = (await s.cara.get(ROOM_URL)).body;
    for (const marker of ['room-stamp', 'room-boundary', 'thread', 'agenda', 'notes']) { expect(a).toContain(`data-testid="${marker}"`); expect(c).toContain(`data-testid="${marker}"`); }
    expect(a).toContain(NOTE_ANA); expect(a).not.toContain(NOTE_CARA);
    expect(c).toContain(NOTE_CARA); expect(c).not.toContain(NOTE_ANA);
    for (const page of [a, c]) { expect(page).toContain(MSG_ANA); expect(page).toContain(MSG_CARA); expect(page).toContain(AGENDA_ANA); }
  });

  it('no other page of either side shows the other side\'s note (case page, desk) [T12]', async () => {
    for (const url of [`/cases/${CASE_1}`, '/desk']) {
      expect((await s.cara.get(url)).body).not.toContain(NOTE_ANA);
      expect((await s.ana.get(url)).body).not.toContain(NOTE_CARA);
    }
  });

  it('SQL as Cara (row-level security): `room_notes` gives only C\'s note; as Ana only A\'s [T12; contract 8.3 "room_notes also needs the reader\'s own organization"]', async () => {
    expect(await t.sqlAs('cara', 'select org_id, body from room_notes')).toEqual([{ org_id: ORG.C, body: NOTE_CARA }]);
    expect(await t.sqlAs('ana', 'select org_id, body from room_notes')).toEqual([{ org_id: ORG.A, body: NOTE_ANA }]);
    expect(await count(t, 'room_notes')).toBe(2);
  });

  it('SQL as a participant: the room, both participants, four agenda items and two messages are readable [contract 8.3 row-level security]', async () => {
    for (const p of ['ana', 'cara'] as const) {
      expect((await t.sqlAs(p, 'select count(*)::int as n from rooms'))[0].n).toBe(1);
      expect((await t.sqlAs(p, 'select count(*)::int as n from room_participants'))[0].n).toBe(2);
      expect((await t.sqlAs(p, 'select count(*)::int as n from room_agenda_items'))[0].n).toBe(4);
      expect((await t.sqlAs(p, 'select count(*)::int as n from room_messages'))[0].n).toBe(2);
    }
  });

  it('the `room.note.added` event of one side is not in the other side\'s event list (API and SQL) [T12; contract 8.1 "read only inside that organization"]', async () => {
    const all = await t.sqlAdmin("select seq, private_org_id from outbox_events where type = 'room.note.added' order by seq");
    expect(all.map((o: any) => o.private_org_id)).toEqual([ORG.A, ORG.C]);
    const seqs = async (c: any) => (await c.get(`/api/cases/${CASE_1}/events`)).json().events.filter((e: any) => e.type === 'room.note.added').map((e: any) => Number(e.seq));
    expect(await seqs(s.ana)).toEqual([Number(all[0].seq)]);
    expect(await seqs(s.cara)).toEqual([Number(all[1].seq)]);
    expect((await t.sqlAs('cara', "select private_org_id from outbox_events where type = 'room.note.added'")).map((o: any) => o.private_org_id)).toEqual([ORG.C]);
    expect((await t.sqlAs('ana', "select private_org_id from outbox_events where type = 'room.note.added'")).map((o: any) => o.private_org_id)).toEqual([ORG.A]);
  });

  it('both participants read the other room events (`room.message.posted`, `room.agenda.added`), which carry `room_id` [contract 8.1 "Room events carry room_id"]', async () => {
    for (const c of [s.ana, s.cara]) {
      const types = (await c.get(`/api/cases/${CASE_1}/events`)).json().events.map((e: any) => e.type);
      expect(types.filter((x: string) => x === 'room.message.posted')).toHaveLength(2);
      expect(types.filter((x: string) => x === 'room.agenda.added')).toHaveLength(1);
    }
    expect(await count(t, 'outbox_events', "type like 'room.%' and type <> 'room.opened' and room_id is null")).toBe(0);
  });

  it('message, agenda and note texts never appear in any `audit_events` or `outbox_events` row [T12; contract 8.1; data model "payload never holds terms"]', async () => {
    const all = await auditAndOutboxText(t);
    for (const m of MARKERS) expect(all).not.toContain(m);
    expect(all).not.toContain('SYN-');
  });

  it('the audit lists of both sides (own organization only) hold no text either, and Cara\'s list has no action of Ana [contract 3 `/audit`]', async () => {
    const a = (await s.ana.get(`/api/cases/${CASE_1}/audit`)).body; const c = (await s.cara.get(`/api/cases/${CASE_1}/audit`)).body;
    for (const m of MARKERS) { expect(a).not.toContain(m); expect(c).not.toContain(m); }
    expect((await s.cara.get(`/api/cases/${CASE_1}/audit`)).json().events.every((e: any) => e.actorOrg === 'C')).toBe(true);
  });

  for (const p of OUTSIDERS) {
    const why = p === 'ben' ? 'the not-selected supplier' : p === 'bo' || p === 'bea' ? 'a member of another organization (B)' : p === 'dev' ? 'the outsider' : 'the platform team';
    it(`the room is unreadable for ${p} (${why}): API 404, page 404 with no data [T12; 4.1 "no implicit access … 404"; contract 8.3 "anyone else 404"]`, async () => {
      const c = await t.as(p);
      expectError(await c.get(ROOM_API), 404, 'not_found');
      const page = await c.get(ROOM_URL);
      expect(page.status).toBe(404);
      for (const m of [...MARKERS, 'Velmora', '49.70', 'data-testid="thread"']) expect(page.body).not.toContain(m);
    });

  }

  it('SQL as each of them (Ben, Bo, Bea, Dev, Priya, Rui, Rhea): 0 rows in rooms, room_participants, room_agenda_items, room_messages and room_notes [T12; contract 8.3 row-level security]', async () => {
    for (const p of OUTSIDERS) for (const table of ROOM_TABLES) expect((await t.sqlAs(p, `select count(*)::int as n from ${table}`))[0].n, `${p} ${table}`).toBe(0);
  });

  it('signed out: the room API and page answer 404 with no data [T12; contract 2.2 "not signed in"]', async () => {
    const anon = t.anonymous();
    expectError(await anon.get(ROOM_API), 404, 'not_found');
    const page = await anon.get(ROOM_URL);
    expect(page.status).toBe(404);
    for (const m of MARKERS) expect(page.body).not.toContain(m);
  });

  it('a refused room read writes one denied audit event [contract 8.3 "anyone else 404 (with a denied audit event)"]', async () => {
    const ben = await t.as('ben');
    const before = await count(t, 'audit_events', "result = 'denied'");
    expect((await ben.get(ROOM_API)).status).toBe(404);
    expect(await count(t, 'audit_events', "result = 'denied'")).toBe(before + 1);
  });

  it('Ben reads no room event at all (API and SQL): no `room.*` and no `gap.acknowledged` type [T12; contract 8.1]', async () => {
    const ben = await t.as('ben');
    const types = (await ben.get(`/api/cases/${CASE_1}/events`)).json().events.map((e: any) => e.type);
    expect(types.filter((x: string) => x.startsWith('room.') || x === 'gap.acknowledged' || x === 'participant.revoked')).toEqual([]);
    expect(await t.sqlAs('ben', "select type from outbox_events where room_id is not null or type like 'room.%'")).toEqual([]);
  });

  it('the operator role has no grant on any of the five room tables [T12, T20; contract 8.3; data model]', async () => {
    for (const table of ROOM_TABLES) {
      let err: any = null;
      try { await t.sqlOperator(`select count(*) from ${table}`); } catch (e) { err = e; }
      expect(err, `pmgt_operator could read ${table}`).not.toBeNull();
      expect(String(err.message ?? err)).toMatch(/permission denied/i);
    }
  });

  it('the control tower shows only status and responsible names: API keys, `case_metadata`, the tower pages hold no text, price or term [T12, T20; contract 8.3 "the tower shows status and the responsible names only"]', async () => {
    const priya = await t.as('priya');
    const api = await priya.get('/api/tower/cases');
    expect(Object.keys(api.json().cases[0]).sort()).toEqual(['caseId', 'deadline', 'gaps', 'responsible', 'stalled', 'status', 'version']);
    expect(api.json().cases[0]).toMatchObject({ status: 'Discussion open', responsible: 'Ana (A) and Cara (C)' });
    const meta = JSON.stringify(await t.sqlOperator('select * from case_metadata')) + JSON.stringify(await t.sqlOperator('select * from audit_metadata'));
    const pages = api.body + (await priya.get('/api/tower/audit')).body + text((await priya.get('/tower')).body) + text((await priya.get('/tower/audit')).body);
    for (const m of [...MARKERS, '49.70', '49650.30', '49,650.30', '49.80', 'S-1', 'acknowledged gap']) { expect(pages).not.toContain(m); expect(meta).not.toContain(m); }
  });
});
