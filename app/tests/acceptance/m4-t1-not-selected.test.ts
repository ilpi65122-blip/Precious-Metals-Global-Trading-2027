// T1, the m4 rows: Ben never learns the winner or a price; Cara in the room never sees Quillstone, B's figures or a
// snapshot (design review part 5.1 T1; 3.4 "After the room opens, Ben's ribbon reads …"; 4.4 `quote.not_selected`
// "no winner, no price"; BLUEPRINT ch. 4 and 6; m4 job file Task 5 and 6; contract 8.1, 8.2, 8.3 "`snapshot` … null for
// the supplier (a snapshot holds other quotes)"). SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { expectError } from './helpers.js';
import { CASE_1, ORG, ok } from './m2-helpers.js';
import { text, walk } from './m3-helpers.js';
import { ROOM_URL, ROOM_API, MSG_ANA, MSG_CARA, NOTE_ANA, AGENDA_ANA, roomStory, roomAct, readRoom } from './m4-helpers.js';

// What Ben must never see: the selected supplier, its person, its figures (C r1: 49.70, goods 49650.30).
const WINNER = ['Velmora', 'Cara', '49.70', '49650.30', '49,650.30', MSG_ANA, MSG_CARA, NOTE_ANA, AGENDA_ANA];
// What Cara must never see: the other supplier, its person, its figures (B r1 and r2), a snapshot.
const OTHER = ['Quillstone', 'Ben', '49.80', '49750.20', '49,750.20', '49870.20', '49,870.20', '120.00', '50.10', '50049.90', '50,049.90', 'S-1'];

describe('T1 after the room opened with Velmora Metals (C)', () => {
  let t: TestApp; let s: Awaited<ReturnType<typeof roomStory>>;
  beforeAll(async () => {
    t = await createTestApp(); s = await roomStory(t, 'C');
    await ok(roomAct(s.ana, 'room.message.post', { body: MSG_ANA }));
    await ok(roomAct(s.cara, 'room.message.post', { body: MSG_CARA }));
    await ok(roomAct(s.ana, 'room.agenda.add', { body: AGENDA_ANA }));
    await ok(roomAct(s.ana, 'room.note.add', { body: NOTE_ANA }));
  });
  afterAll(async () => { await t.close(); });

  it('Ben\'s API answers (me, cases, case, rfq, quotes, events, audit) hold no "Velmora", no "Cara", no 49.70 and no room text [T1; job file Task 6 "not told who was selected, or at what price"]', async () => {
    for (const url of ['/api/me', '/api/cases', `/api/cases/${CASE_1}`, `/api/cases/${CASE_1}/rfq`, `/api/cases/${CASE_1}/quotes`, `/api/cases/${CASE_1}/events`, `/api/cases/${CASE_1}/audit`]) {
      const r = await s.ben.get(url);
      expect(r.status, r.body).toBe(200);
      for (const w of WINNER) expect(r.body, w).not.toContain(w);
      expect(r.body).not.toContain(ORG.C);
      expect(r.body).not.toContain(s.room.roomId);
    }
  });

  it('Ben\'s pages (desk, case) hold no "Velmora", no "Cara", no 49.70 and no room link [T1; contract 8.4]', async () => {
    for (const url of ['/desk', `/cases/${CASE_1}`]) {
      const r = await s.ben.get(url);
      expect(r.status).toBe(200);
      for (const w of WINNER) expect(text(r.body), w).not.toContain(w);
      expect(r.body).not.toContain(ROOM_URL);
      expect(r.body).not.toContain('S-1');
    }
  });

  it('Ben\'s case answer has no key that names a room, a selection or a snapshot [T1; contract 8.2 "Not selected · — · none"]', async () => {
    const { keys } = walk((await s.ben.get(`/api/cases/${CASE_1}`)).json());
    expect(keys.filter((k) => /room|select|snapshot|winner|discussion/i.test(k))).toEqual([]);
  });

  it('Ben gets 404 on the room, the comparison, the snapshot, and on C\'s quote, revision and gaps [T1; contract 6.6, 7.3, 8.3]', async () => {
    const [gap] = await t.sqlAdmin('select id from gaps limit 1');
    for (const url of [ROOM_API, `/api/cases/${CASE_1}/comparison`, `/api/snapshots/${s.room.snapshotId}`, `/api/quotes/${s.c1.quoteId}`, `/api/revisions/${s.c1.revisionId}`, `/api/gaps/${gap.id}`]) {
      expectError(await s.ben.get(url), 404, 'not_found');
    }
    for (const url of [ROOM_URL, `/cases/${CASE_1}/discussion/new?revision=${s.c1.revisionId}`]) expect((await s.ben.get(url)).status, url).toBe(404);
  });

  it('`quote.not_selected` as Ben reads it (SQL, row-level security): payload `{}`, about his own quote, nothing that names C or the room [T1; 4.4; contract 8.1 "payload {}: no winner, no price"]', async () => {
    const rows = await t.sqlAs('ben', "select * from outbox_events where type = 'quote.not_selected'");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ payload: {}, supplier_org_id: ORG.B, target_id: s.b2.quoteId, room_id: null });
    const row = JSON.stringify(rows[0]);
    for (const w of [ORG.C, s.room.roomId, s.c1.quoteId, s.c1.revisionId, '49.70', 'Velmora']) expect(row).not.toContain(w);
  });

  it('SQL as Ben: no outbox event about C, the room or a gap; no audit event of another organization; no row of C\'s quote, the snapshot or the room [T1; data model row-level security]', async () => {
    expect(await t.sqlAs('ben', "select type from outbox_events where supplier_org_id = $1 or room_id is not null or type in ('room.opened', 'gap.acknowledged', 'comparison.reviewed')", [ORG.C])).toEqual([]);
    expect(await t.sqlAs('ben', 'select action from audit_events where actor_org_id <> $1', [ORG.B])).toEqual([]);
    expect(await t.sqlAs('ben', 'select id from quotes where supplier_org_id <> $1', [ORG.B])).toEqual([]);
    expect(await t.sqlAs('ben', 'select id from quote_revisions where id = $1', [s.c1.revisionId])).toEqual([]);
    expect(await t.sqlAs('ben', 'select id from comparison_snapshots')).toEqual([]);
    expect(await t.sqlAs('ben', 'select id from rooms')).toEqual([]);
  });

  it('Ben\'s audit list holds no `quote.not_select`, `room.open` or `gap.acknowledge` entry of Ana [T1; contract 3 "own org\'s events on that case only"]', async () => {
    const ev = (await s.ben.get(`/api/cases/${CASE_1}/audit`)).json().events;
    expect(ev.every((e: any) => e.actorOrg === 'B')).toBe(true);
    expect(ev.filter((e: any) => /^room\.|not_select|gap\./.test(e.action))).toEqual([]);
  });

  it('Cara\'s room read has `snapshot: null`, no snapshot id and nothing of B [T1; contract 8.3]', async () => {
    const r = await s.cara.get(ROOM_API);
    expect(r.status).toBe(200);
    expect(r.json().room.snapshot).toBeNull();
    for (const w of OTHER) expect(r.body, w).not.toContain(w);
    expect(r.body).not.toContain(s.room.snapshotId);
    expect(r.body).not.toContain(ORG.B);
    expect(r.body).not.toContain(s.b2.revisionId);
    const { keys } = walk(r.json());
    expect(keys.filter((k) => /snapshotId|notSelected|comparison/i.test(k))).toEqual([]);
    expect((await readRoom(s.ana)).room.snapshot).toBe('S-1');
  });

  it('Cara\'s room page shows the thread and agenda but never Quillstone, B\'s figures or a snapshot label [T1; job file Task 5 "without any snapshot"]', async () => {
    const page = (await s.cara.get(ROOM_URL)).body;
    expect(page).toContain(MSG_ANA);
    for (const w of OTHER) expect(text(page), w).not.toContain(w);
    expect(page).not.toContain(s.room.snapshotId);
    expect(text((await s.ana.get(ROOM_URL)).body)).toContain('S-1');
  });

  it('Cara\'s other API answers and pages (cases, case, rfq, quotes, events, audit, desk, case page) still hold nothing of B and no snapshot [T1; contract 6.6]', async () => {
    for (const url of ['/api/cases', `/api/cases/${CASE_1}`, `/api/cases/${CASE_1}/rfq`, `/api/cases/${CASE_1}/quotes`, `/api/cases/${CASE_1}/events`, `/api/cases/${CASE_1}/audit`, '/desk', `/cases/${CASE_1}`]) {
      const r = await s.cara.get(url);
      expect(r.status).toBe(200);
      const body = url.startsWith('/api') ? r.body : text(r.body);
      for (const w of OTHER) expect(body, w).not.toContain(w);
      expect(r.body).not.toContain(ORG.B);
    }
  });

  it('Cara gets 404 on the comparison and the snapshot; SQL as Cara: no snapshot, no `quote.not_selected`, no row of B\'s quote [T1; contract 7.3, 8.1]', async () => {
    expectError(await s.cara.get(`/api/cases/${CASE_1}/comparison`), 404, 'not_found');
    expectError(await s.cara.get(`/api/snapshots/${s.room.snapshotId}`), 404, 'not_found');
    expectError(await s.cara.get(`/api/revisions/${s.b2.revisionId}`), 404, 'not_found');
    expect(await t.sqlAs('cara', 'select id from comparison_snapshots')).toEqual([]);
    expect(await t.sqlAs('cara', "select type from outbox_events where type = 'quote.not_selected' or supplier_org_id = $1", [ORG.B])).toEqual([]);
    expect(await t.sqlAs('cara', 'select id from quotes where supplier_org_id <> $1', [ORG.C])).toEqual([]);
    expect(await t.sqlAs('cara', 'select snapshot_id from rooms').then((r) => r.length)).toBe(1); // the room row is hers to read; the snapshot it points at is not
  });

  it('after the discussion is closed Ben still reads "Not selected" and still learns nothing [contract 8.2 `Closed` row]', async () => {
    await ok(roomAct(s.cara, 'room.close', { reason: 'synthetic: finished' }));
    const r = await s.ben.get(`/api/cases/${CASE_1}`);
    expect(r.json().case).toMatchObject({ status: 'Not selected', responsible: '—', nextAction: 'none' });
    const page = text((await s.ben.get(`/cases/${CASE_1}`)).body);
    for (const w of [...WINNER, 'synthetic: finished']) expect(page, w).not.toContain(w);
    expectError(await s.ben.get(ROOM_API), 404, 'not_found');
  });
});
