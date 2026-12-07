// T18 stale snapshot, the m3 part (design review part 5.1 T18; 3.3 G-Freshness "the buyer's comparison snapshot equals
// the live revision set"; 4.2 "Comparison snapshot: immutable row; current or stale is computed … never stored"; 4.3
// "Snapshot integrity"; m3 job file Task 2 and 3, Output T18; contract 7.1 comparison.snapshot, 7.3 `reviewed`; data
// model `comparison_snapshots`). The `room.open` 409 of T18 is m4: not built, no test here.
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { CASE_1, C_FULL, ok, playStory, supplierAct, buyerAct, caseVersion, moveClockTo, expectOneOk, expectDbRefuses } from './m2-helpers.js';
import { REASON, B_R3, text, comparison, snap, correct, count } from './m3-helpers.js';

const sorted = (a: string[]) => [...a].sort();

describe('T18 S-1, the same set again, Ben revises, S-2', () => {
  let t: TestApp; let ana: Client; let s: Awaited<ReturnType<typeof playStory>>; let s1: any; let b3: any; let s2: any;
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); ana = s.ana; });
  afterAll(async () => { await t.close(); });

  it('before any review: `reviewed` is null and the page offers "Mark this comparison as reviewed" [contract 7.3 `reviewed`, Pages]', async () => {
    expect((await comparison(ana)).reviewed).toBeNull();
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    expect(text(page)).toContain('Mark this comparison as reviewed');
    expect(text(page)).not.toContain('A quote changed since you reviewed it');
  });

  it('`comparison.snapshot` → S-1 of {B r2, C r1}, `created: true`: one audit, one `comparison.reviewed` outbox event, case version + 1 [T18; contract 7.1]', async () => {
    const v = await caseVersion(t);
    const r = (await expectOneOk(t, () => snap(t, ana), 'comparison.snapshot', 'comparison.reviewed', 'ana')).json();
    s1 = r.result;
    expect(r).toMatchObject({ ok: true, action: 'comparison.snapshot', caseId: CASE_1, caseVersion: v + 1 });
    expect(s1).toMatchObject({ caseId: CASE_1, status: 'Quotes under review', label: 'S-1', created: true });
    expect(sorted(s1.revisionIds)).toEqual(sorted([s.b2.revisionId, s.c1.revisionId]));
    expect(await t.sqlAdmin('select id, case_id, seq from comparison_snapshots')).toEqual([{ id: s1.snapshotId, case_id: CASE_1, seq: 1 }]);
  });

  it('the comparison says `reviewed: { id, label: "S-1", at: "D1 11:30", current: true }`; the page "Reviewed as S-1 at D1 11:30 · current" [job file Task 2; contract 7.3]', async () => {
    expect((await comparison(ana)).reviewed).toEqual({ id: s1.snapshotId, label: 'S-1', at: 'D1 11:30', current: true });
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    expect(page).toContain('data-testid="reviewed"');
    expect(text(page)).toContain('Reviewed as S-1 at D1 11:30 · current');
    expect(text(page)).not.toContain('A quote changed since you reviewed it');
  });

  it('`GET /api/snapshots/:id` gives S-1 with its revision ids, figures and `current: true` [contract 7.3]', async () => {
    const r = await ana.get(`/api/snapshots/${s1.snapshotId}`);
    expect(r.status, r.body).toBe(200);
    const sn = r.json().snapshot;
    expect(Object.keys(sn).sort()).toEqual(['at', 'caseId', 'current', 'figures', 'id', 'label', 'revisionIds'].sort());
    expect(sn).toMatchObject({ id: s1.snapshotId, caseId: CASE_1, label: 'S-1', current: true });
    expect(sorted(sn.revisionIds)).toEqual(sorted([s.b2.revisionId, s.c1.revisionId]));
  });

  it('saving the same set again returns the same snapshot: `created: false`, still one row, one audit and outbox event, case version + 1 [T18; contract 7.1 "no row is added. Case version + 1 either way"; 4.3 UNIQUE (case_id, hash)]', async () => {
    const v = await caseVersion(t);
    const r = (await expectOneOk(t, () => snap(t, ana), 'comparison.snapshot', 'comparison.reviewed', 'ana')).json();
    expect(r.result).toMatchObject({ snapshotId: s1.snapshotId, label: 'S-1', created: false });
    expect(r.caseVersion).toBe(v + 1);
    expect(await count(t, 'comparison_snapshots')).toBe(1);
    expect((await comparison(ana)).reviewed).toMatchObject({ label: 'S-1', current: true });
  });

  it('a correction request does not change the live revision set: S-1 stays current [contract 7.1 "under_review or correction_requested"]', async () => {
    await ok(correct(t, ana, s.c1.revisionId, REASON));
    expect((await comparison(ana)).reviewed).toMatchObject({ id: s1.snapshotId, label: 'S-1', current: true });
    expect((await ok(snap(t, ana))).result).toMatchObject({ label: 'S-1', created: false });
  });

  it('Ben submits r3 → `reviewed.current: false` (still S-1) and the page says "A quote changed since you reviewed it" [T18 "B revises after Ana loaded" the snapshot; 3.3 G-Freshness text; job file Task 3]', async () => {
    b3 = (await ok(supplierAct(s.ben, 'quote.revise', B_R3))).result;
    expect(b3.revisionNo).toBe(3);
    expect((await comparison(ana)).reviewed).toEqual({ id: s1.snapshotId, label: 'S-1', at: 'D1 11:30', current: false });
    expect((await ana.get(`/api/snapshots/${s1.snapshotId}`)).json().snapshot.current).toBe(false);
    const tx = text((await ana.get(`/cases/${CASE_1}`)).body);
    expect(tx).toContain('A quote changed since you reviewed it');
    expect(tx).not.toContain('Reviewed as S-1 at D1 11:30 · current');
  });

  it('S-1 itself did not change when it went out of date: same row, same revision ids and figures [4.2 "immutable row"]', async () => {
    const sn = (await ana.get(`/api/snapshots/${s1.snapshotId}`)).json().snapshot;
    expect(sorted(sn.revisionIds)).toEqual(sorted([s.b2.revisionId, s.c1.revisionId]));
    expect(JSON.stringify(sn.figures)).toContain('49870.20'); // B r2's known total, not r3's
    expect(JSON.stringify(sn.figures)).not.toContain('49820.25');
  });

  it('a new snapshot is S-2 of {B r3, C r1}, `created: true`, current; S-1 stays stored and out of date [T18; job file Task 3 "she marks it again (S-2)"]', async () => {
    await moveClockTo(t, 'D1 12:15');
    s2 = (await ok(snap(t, ana))).result;
    expect(s2).toMatchObject({ label: 'S-2', created: true });
    expect(s2.snapshotId).not.toBe(s1.snapshotId);
    expect(sorted(s2.revisionIds)).toEqual(sorted([b3.revisionId, s.c1.revisionId]));
    expect((await comparison(ana)).reviewed).toEqual({ id: s2.snapshotId, label: 'S-2', at: 'D1 12:15', current: true });
    expect((await t.sqlAdmin('select seq from comparison_snapshots order by seq')).map((r: any) => r.seq)).toEqual([1, 2]);
    expect((await ana.get(`/api/snapshots/${s1.snapshotId}`)).json().snapshot).toMatchObject({ label: 'S-1', current: false });
    expect((await ana.get(`/api/snapshots/${s2.snapshotId}`)).json().snapshot).toMatchObject({ label: 'S-2', current: true });
    expect(text((await ana.get(`/cases/${CASE_1}`)).body)).toContain('Reviewed as S-2 at D1 12:15 · current');
  });

  it('Cara\'s answer r2 makes S-2 out of date; the newest snapshot is shown with `current: false` [contract 7.3 "otherwise the newest snapshot with current: false"]', async () => {
    await ok(supplierAct(s.cara, 'quote.revise', C_FULL));
    expect((await comparison(ana)).reviewed).toMatchObject({ id: s2.snapshotId, label: 'S-2', current: false });
    expect(text((await ana.get(`/cases/${CASE_1}`)).body)).toContain('A quote changed since you reviewed it');
    expect((await ok(snap(t, ana))).result).toMatchObject({ label: 'S-3', created: true });
  });

  it('`current` is computed, not stored: `comparison_snapshots` has no current / stale / status column [4.2 "never stored"; data model]', async () => {
    const cols = (await t.sqlAdmin(`select column_name from information_schema.columns where table_name = 'comparison_snapshots'`)).map((c: any) => c.column_name);
    expect(cols).toEqual(expect.arrayContaining(['id', 'case_id', 'revision_ids', 'figures', 'hash', 'seq']));
    expect(cols.filter((c: string) => /current|stale|status|fresh|out_of_date|valid/i.test(c))).toEqual([]);
  });

  it('the database has UNIQUE (case_id, hash) and refuses a second row with the same hash [4.3 "Snapshot integrity"]', async () => {
    const idx = (await t.sqlAdmin(`select indexdef from pg_indexes where tablename = 'comparison_snapshots'`)).map((i: any) => i.indexdef as string);
    expect(idx.filter((d) => /UNIQUE/i.test(d) && /\(case_id, hash\)/.test(d))).toHaveLength(1);
    await expectDbRefuses(t, `insert into comparison_snapshots (id, case_id, rfq_id, seq, revision_ids, figures, hash, created_at, created_by)
      select gen_random_uuid(), case_id, rfq_id, 99, revision_ids, figures, hash, created_at, created_by from comparison_snapshots where id = $1`, [s1.snapshotId]);
    expect(await count(t, 'comparison_snapshots')).toBe(3);
  });

  for (const [name, sql, params] of [
    ['UPDATE of the figures', `update comparison_snapshots set figures = '{}'::jsonb where id = $1`, true],
    ['UPDATE of the revision ids', `update comparison_snapshots set revision_ids = '{}' where id = $1`, true],
    ['UPDATE of the hash', `update comparison_snapshots set hash = 'synthetic' where id = $1`, true],
    ['DELETE', `delete from comparison_snapshots where id = $1`, true],
    ['TRUNCATE', `truncate comparison_snapshots`, false],
  ] as const) {
    it(`the database refuses ${name} on a snapshot (immutable) [4.3 "Revisions immutable … (also on corrections, snapshots …)"; data model]`, async () => {
      const before = await t.sqlAdmin('select id, seq, hash, revision_ids::text as r, figures::text as f from comparison_snapshots order by seq');
      await expectDbRefuses(t, sql, params ? [s1.snapshotId] : []);
      expect(await t.sqlAdmin('select id, seq, hash, revision_ids::text as r, figures::text as f from comparison_snapshots order by seq')).toEqual(before);
    });
  }
});

describe('T18 a snapshot also goes out of date when a quote leaves the live set', () => {
  const CASES: Array<[string, string, (t: TestApp, s: Awaited<ReturnType<typeof playStory>>) => Promise<unknown>, 'b2' | 'c1']> = [
    ['Ben withdraws his quote', 'contract 7.1 live set "under_review or correction_requested"; 6.2 quote.withdraw', async (_t, s) => ok(supplierAct(s.ben, 'quote.withdraw', { reason: 'synthetic' })), 'c1'],
    ['Ana revokes Velmora\'s invitation', 'contract 7.1 live set "whose invitation is not revoked"; 6.2 invitation.revoke', async (t, s) => ok(buyerAct(t, s.ana, 'invitation.revoke', { invitationId: s.invC, reason: 'synthetic revoke' })), 'b2'],
    ['C r1\'s validity ends at D2 12:00 (expiry sweep)', 'contract 6.4 expiry sweep; 4.2 quote "expired"', async (t) => moveClockTo(t, 'D2 12:00'), 'b2'],
  ];
  for (const [name, section, change, left] of CASES) {
    it(`${name} → S-1 \`current: false\`, the page says "A quote changed since you reviewed it"; the next snapshot is S-2 of the one quote left [T18; ${section}]`, async () => {
      const t = await createTestApp();
      try {
        const s = await playStory(t);
        const s1 = (await ok(snap(t, s.ana))).result;
        expect((await comparison(s.ana)).reviewed).toMatchObject({ label: 'S-1', current: true });
        await change(t, s);
        expect((await comparison(s.ana)).reviewed).toMatchObject({ id: s1.snapshotId, label: 'S-1', current: false });
        expect((await s.ana.get(`/api/snapshots/${s1.snapshotId}`)).json().snapshot.current).toBe(false);
        expect(text((await s.ana.get(`/cases/${CASE_1}`)).body)).toContain('A quote changed since you reviewed it');
        const s2 = (await ok(snap(t, s.ana))).result;
        expect(s2).toMatchObject({ label: 'S-2', created: true });
        expect(s2.revisionIds).toEqual([s[left].revisionId]);
        expect(await count(t, 'comparison_snapshots')).toBe(2);
      } finally { await t.close(); }
    });
  }
});
