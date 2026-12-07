// T19: opening with C r1 needs all three gaps acknowledged; they appear as agenda items (design review part 5.1 T19;
// 3.3 G-Acknowledge "buyer ticks each open gap; gaps carried into the room agenda", text "Acknowledge 1 open gap to
// continue"; 4.2 gap `acknowledged_into_room`; 4.3 transaction step 4 "422 otherwise"; decision D-2; m4 job file Task 2
// and 3; contract 8.1 `room.open` check 6, 8.3 `agenda`). SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { playStory, expectOneDenied } from './m2-helpers.js';
import { count, buyerCase } from './m3-helpers.js';
import { type Story, DEAD_ID, GAP_AGENDA, review, gapIds, sendOpen, readRoom, expectNoWrite } from './m4-helpers.js';

describe('T19 G-Acknowledge on C r1 (three gaps: freight, insurance, tax)', () => {
  let t: TestApp; let s: Story; let snapshotId = ''; let gaps: string[] = [];
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); snapshotId = await review(t, s.ana); gaps = await gapIds(s.ana, 'C'); });
  afterAll(async () => { await t.close(); });
  const open = (acknowledgedGaps: unknown) => sendOpen(t, s.ana, acknowledgedGaps === undefined ? { revisionId: s.c1.revisionId, snapshotId } : { revisionId: s.c1.revisionId, snapshotId, acknowledgedGaps });
  const refused = (acknowledgedGaps: unknown, message?: string) =>
    expectNoWrite(t, () => expectOneDenied(t, () => open(acknowledgedGaps), 422, message, 'invalid_input'));

  it('the comparison lists the three open gaps of C r1 with their ids [contract 8.3 column `gaps`]', async () => {
    expect(gaps).toHaveLength(3);
    expect(new Set(gaps).size).toBe(3);
  });

  it('none acknowledged → 422 "Acknowledge 3 open gaps to continue", nothing written [T19; contract 8.1 check 6]', async () => {
    await refused([], 'Acknowledge 3 open gaps to continue');
  });

  it('one acknowledged → 422 "Acknowledge 2 open gaps to continue" (the number still missing) [contract 8.1 check 6]', async () => {
    await refused([gaps[0]], 'Acknowledge 2 open gaps to continue');
  });

  it('two acknowledged → 422 "Acknowledge 1 open gap to continue", nothing written [T19; 3.3 G-Acknowledge text]', async () => {
    await refused([gaps[0], gaps[2]], 'Acknowledge 1 open gap to continue');
  });

  it('the same gap three times does not count as three → 422 [T19 "all three gaps"]', async () => {
    await refused([gaps[0], gaps[0], gaps[0]]);
  });

  it('an id that is not an open gap of the revision (next to the three real ones) → 422, nothing written [contract 8.1 check 6]', async () => {
    await refused([...gaps, DEAD_ID]);
  });

  it('`acknowledgedGaps` that is not a list of ids → 422 [contract 8.1 check 2]', async () => {
    await refused('all');
    await refused([1, 2, 3]);
  });

  it('after the refusals: no room, C r1 gaps still `open`, case still "Quotes under review" with 3 gaps [T19 "nothing written"]', async () => {
    expect(await count(t, 'rooms')).toBe(0);
    expect((await t.sqlAdmin('select status from gaps')).map((g: any) => g.status)).toEqual(['open', 'open', 'open']);
    expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Quotes under review', gaps: 3 });
  });

  it('all three acknowledged → 200 with `agendaItems: 3` [T19; contract 8.1 Results]', async () => {
    const r = await open(gaps);
    expect(r.status, r.body).toBe(200);
    expect(r.json().result).toMatchObject({ status: 'Discussion open', revisionId: s.c1.revisionId, agendaItems: 3 });
  });

  it('the three gaps are agenda items with the contract\'s texts, in the order freight, insurance, tax; source `gap`, status `open` [T19; job file Task 3; contract 8.3 `agenda`]', async () => {
    const agenda = (await readRoom(s.ana)).room.agenda;
    expect(agenda.map((a: any) => a.body)).toEqual(GAP_AGENDA('r1'));
    expect(agenda.map((a: any) => [a.seq, a.source, a.status, a.resolvedBy])).toEqual([[1, 'gap', 'open', null], [2, 'gap', 'open', null], [3, 'gap', 'open', null]]);
    expect((await readRoom(s.cara)).room.agenda.map((a: any) => a.body)).toEqual(GAP_AGENDA('r1'));
  });

  it('each gap row is `acknowledged_into_room` and each agenda item points at its gap once [4.2 gap states; data model `gap_id UNIQUE`]', async () => {
    expect((await t.sqlAdmin('select status from gaps')).map((g: any) => g.status)).toEqual(['acknowledged_into_room', 'acknowledged_into_room', 'acknowledged_into_room']);
    expect((await t.sqlAdmin('select gap_id from room_agenda_items order by seq')).map((a: any) => a.gap_id)).toEqual(gaps);
  });

  it('the case shows gaps 0 for the buyer and in the control tower [contract 8.1 Effect "gaps 0"; 8.2]', async () => {
    expect((await buyerCase(s.ana)).case.gaps).toBe(0);
    const tower = (await (await t.as('priya')).get('/api/tower/cases')).json().cases[0];
    expect(tower.gaps).toBe(0);
  });

  it('an acknowledged gap is never shown as zero: the selected quote in the room has `freight`, `insurance`, `taxStatus` and `knownTotal` null [BLUEPRINT ch. 6; contract 8.3 `selected`]', async () => {
    expect((await readRoom(s.ana)).room.selected).toMatchObject({ revisionNo: 1, unitPrice: '49.70', goodsTotal: '49650.30', freight: null, insurance: null, taxStatus: null, knownTotal: null });
  });
});

describe('T19: a quote without gaps (B r2)', () => {
  it('opens with an empty list and gives no agenda item [T19; contract 8.1]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      const snapshotId = await review(t, s.ana);
      const r = await sendOpen(t, s.ana, { revisionId: s.b2.revisionId, snapshotId, acknowledgedGaps: [] });
      expect(r.status, r.body).toBe(200);
      expect(r.json().result.agendaItems).toBe(0);
      expect((await readRoom(s.ana)).room.agenda).toEqual([]);
      expect(await count(t, 'room_agenda_items')).toBe(0);
      expect(await count(t, 'outbox_events', "type = 'gap.acknowledged'")).toBe(0);
    } finally { await t.close(); }
  });

  it('needs no list at all: `acknowledgedGaps` left out → 200, no agenda item [T19 "needs no list"]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      const snapshotId = await review(t, s.ana);
      const r = await sendOpen(t, s.ana, { revisionId: s.b2.revisionId, snapshotId });
      expect(r.status, r.body).toBe(200);
      expect(await count(t, 'room_agenda_items')).toBe(0);
    } finally { await t.close(); }
  });

  it('acknowledging a gap of another quote (C r1\'s freight) while opening B r2 → 422, nothing written [contract 8.1 check 6 "not an open gap of this revision"]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      const snapshotId = await review(t, s.ana);
      const cGaps = await gapIds(s.ana, 'C');
      await expectNoWrite(t, () => expectOneDenied(t, () => sendOpen(t, s.ana, { revisionId: s.b2.revisionId, snapshotId, acknowledgedGaps: [cGaps[0]] }), 422, undefined, 'invalid_input'));
    } finally { await t.close(); }
  });
});
