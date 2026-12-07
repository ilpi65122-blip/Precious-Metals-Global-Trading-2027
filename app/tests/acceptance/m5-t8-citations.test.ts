// T8 JARVIS citations equal the snapshot's revisions; an explanation is out of date after a change (design review part 5
// T8; 3.4 "Step 4"; 4.2 "JARVIS task / draft"; BLUEPRINT ch. 7 "cited, invalidated on change"; m5 job file Task 3, 4, 6;
// contract 9.2 sample story and "Status of a task", 9.3).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, ORG, B_R1, ok, supplierAct, buyerAct, moveClockTo } from './m2-helpers.js';
import { correct } from './m3-helpers.js';
import { openRoom, review } from './m4-helpers.js';
import { type Asked, EXPLAIN_S1, DRAFT_TEXT, EXPLAIN_S2, REVCMP_C, CHECK_C_R1, ADVICE, askedStory, panel, tasksOf, linesOf, allowedCites, reviewAndAsk, caraR2, explain, count } from './m5-helpers.js';

describe('T8 the explanation of S-1 in the sample story', () => {
  let t: TestApp; let s: Asked; let allowed: string[];
  beforeAll(async () => { t = await createTestApp(); s = await askedStory(t); allowed = await allowedCites(s.ana); });
  afterAll(async () => { await t.close(); });

  it('Ana has exactly one comparison explanation, by agent 04, status `current` [contract 9.2 table row `jarvis.explain.requested`]', async () => {
    const ex = tasksOf(await panel(s.ana), 'comparison_explanation');
    expect(ex.length).toBe(1);
    expect(ex[0]).toMatchObject({ kind: 'comparison_explanation', agent: '04', status: 'current' });
  });

  EXPLAIN_S1.forEach((line, i) => {
    it(`line ${i + 1} reads word for word "${line.text.slice(0, 48)}…" and cites [${line.cites.join(', ')}] [contract 9.2 sample story, line ${i + 1}]`, async () => {
      expect(linesOf(s.explanation)[i]).toEqual(line);
    });
  });

  it('the explanation has six lines, no more [contract 9.2 sample story; job file Task 3 "six cited lines"]', async () => {
    expect(linesOf(s.explanation)).toEqual(EXPLAIN_S1);
  });

  it('every line cites at least one source and only revisions of snapshot S-1 (B r2, C r1) plus "B r1→r2" for the revised one [T8; contract 9.2 "citations are exactly its revisions"]', async () => {
    expect(allowed.sort()).toEqual(['B r1→r2', 'B r2', 'C r1']);
    for (const l of s.explanation.lines) {
      expect(l.cites.length, l.text).toBeGreaterThan(0);
      for (const c of l.cites) expect(allowed, `${l.text} cites ${c}`).toContain(c);
    }
  });

  it('together the lines cite every revision of the snapshot: none is left out [T8 "citations equal the snapshot\'s revisions"]', async () => {
    const used = new Set(s.explanation.lines.flatMap((l: any) => l.cites));
    expect([...used].sort()).toEqual(['B r1→r2', 'B r2', 'C r1']);
  });

  it('the stored snapshot of the explanation is S-1 with exactly the two cited revisions [T8; contract 7.3 `GET /api/snapshots/:id`]', async () => {
    const snap = (await s.ana.get(`/api/snapshots/${s.snapshotId}`)).json().snapshot;
    expect(snap.label).toBe('S-1');
    expect([...snap.revisionIds].sort()).toEqual([s.b2.revisionId, s.c1.revisionId].sort());
    expect((await t.sqlAdmin("select snapshot_id from jarvis_tasks where kind = 'comparison_explanation'"))[0].snapshot_id).toBe(s.snapshotId);
  });

  it('one draft, to Cara (C), source C r1, pending, with the text of contract 9.2 word for word [contract 9.2 "one draft to Cara (C)"; job file Task 4]', async () => {
    expect(s.explanation.drafts.length).toBe(1);
    expect(s.draft).toMatchObject({ to: 'Cara (C)', cite: 'C r1', body: DRAFT_TEXT, status: 'pending', finalBody: null, decidedAt: null });
  });

  it('no draft is written for B r2, which has no gap [contract 9.2 "one draft per quote of that snapshot that has gaps"]', async () => {
    expect(await count(t, 'jarvis_drafts')).toBe(1);
    expect((await t.sqlAdmin('select revision_id, audience_user_id, reviewer_user_id from jarvis_drafts'))[0]).toEqual({ revision_id: s.c1.revisionId, audience_user_id: t.personas.cara.userId, reviewer_user_id: t.personas.ana.userId });
  });

  it('no line and no draft holds a word of ranking or advice [contract 9.2 last paragraph; design review 3.4 "never recommends a supplier"]', async () => {
    for (const task of (await panel(s.ana)).tasks) {
      for (const l of task.lines) expect(l.text).not.toMatch(ADVICE);
      for (const d of task.drafts) expect(d.body).not.toMatch(ADVICE);
    }
  });

  it('`ask` reads S-1, asked at D1 11:30, answered [contract 9.3 `ask`]', async () => {
    expect((await panel(s.ana)).ask).toEqual({ snapshotId: s.snapshotId, label: 'S-1', asked: 'D1 11:30', answered: true });
  });
});

const explanationStatus = async (s: Asked) => tasksOf(await panel(s.ana), 'comparison_explanation').map((x: any) => x.status);

describe('T8 the explanation is out of date after a quote changes, closed when the request is closed', () => {
  let t: TestApp; let s: Asked;
  const fresh = async () => { t = await createTestApp(); s = await askedStory(t); expect(await explanationStatus(s)).toEqual(['current']); };

  it('after Ben revises (B r3) the S-1 explanation is `out of date`; its lines are kept as written [T8; contract 9.2 "Status of a task"]', async () => {
    await fresh();
    try {
      await ok(supplierAct(s.ben, 'quote.revise', { ...B_R1, unitPrice: '49.75', freight: '120.00' }));
      await t.jarvis.tick();
      const ex = tasksOf(await panel(s.ana), 'comparison_explanation');
      expect(ex.map((x: any) => x.status)).toEqual(['out of date']);
      expect(linesOf(ex[0])).toEqual(EXPLAIN_S1);
    } finally { await t.close(); }
  });

  it('after Cara withdraws the S-1 explanation is `out of date` and its draft is shown `superseded` [T8; contract 9.2 "shown as superseded"]', async () => {
    await fresh();
    try {
      await ok(supplierAct(s.cara, 'quote.withdraw', {}));
      const ex = tasksOf(await panel(s.ana), 'comparison_explanation')[0];
      expect(ex.status).toBe('out of date');
      expect(ex.drafts[0].status).toBe('superseded');
    } finally { await t.close(); }
  });

  it('after C r1 expires at D2 12:00 the S-1 explanation is `out of date` [T8; contract 6.4 expiry sweep, 9.2]', async () => {
    await fresh();
    try {
      await moveClockTo(t, 'D2 12:00');
      expect(await explanationStatus(s)).toEqual(['out of date']);
    } finally { await t.close(); }
  });

  it('after a correction by hand on C r1 the set is the same: the explanation stays `current` (the live set includes a returned quote) [contract 7.1 "live revision set", 9.2]', async () => {
    await fresh();
    try {
      await ok(correct(t, s.ana, s.c1.revisionId));
      expect(await explanationStatus(s)).toEqual(['current']);
    } finally { await t.close(); }
  });

  it('after Ana cancels the request the explanation is `closed` [T8; contract 9.2 "`closed` (the request is no longer open)"]', async () => {
    await fresh();
    try {
      await ok(buyerAct(t, s.ana, 'rfq.cancel', { reason: 'synthetic: no longer needed' }));
      const r = await s.ana.get(`/api/jarvis/tasks/${s.explanation.id}`);
      expect(r.status, r.body).toBe(200);
      expect(r.json().task.status).toBe('closed');
    } finally { await t.close(); }
  });

  it('after the discussion is opened with B (request closed) the explanation is `closed` and the pending draft is `superseded` [T8; contract 9.2]', async () => {
    await fresh();
    try {
      await openRoom(t, s, 'B');
      const ex = tasksOf(await panel(s.ana), 'comparison_explanation')[0];
      expect(ex.status).toBe('closed');
      expect(ex.drafts[0].status).toBe('superseded');
    } finally { await t.close(); }
  });
});

describe('T8 after C r2, a new review S-2 and a new ask', () => {
  let t: TestApp; let s: Asked; let s2: string; let p: any;
  beforeAll(async () => {
    t = await createTestApp(); s = await askedStory(t);
    await caraR2(s.cara); await t.jarvis.tick();
    s2 = await reviewAndAsk(t, s.ana); await t.jarvis.tick();
    p = await panel(s.ana);
  });
  afterAll(async () => { await t.close(); });

  it('the new explanation reads "Both totals known. C r2 49,790.30 SYN is 79.90 lower than B r2 49,870.20 SYN. Both exclude tax." [contract 9.2; job file Task 6]', async () => {
    const ex = tasksOf(p, 'comparison_explanation');
    expect(ex.length).toBe(2);
    expect(ex[0].status).toBe('current'); // newest first
    expect(ex[0].lines.map((l: any) => l.text)).toContain(EXPLAIN_S2);
  });

  it('the new explanation cites only S-2\'s revisions (B r2, C r2, B r1→r2, C r1→r2) and never C r1 alone [T8]', async () => {
    const allowed = await allowedCites(s.ana);
    expect(allowed.sort()).toEqual(['B r1→r2', 'B r2', 'C r1→r2', 'C r2']);
    for (const l of tasksOf(p, 'comparison_explanation')[0].lines) {
      expect(l.cites.length).toBeGreaterThan(0);
      for (const c of l.cites) expect(allowed, `${l.text} cites ${c}`).toContain(c);
    }
  });

  it('the new explanation has no draft: no quote of S-2 has a gap [contract 9.2 "no draft"]', async () => {
    expect(tasksOf(p, 'comparison_explanation')[0].drafts).toEqual([]);
    expect(await count(t, 'jarvis_drafts')).toBe(1);
  });

  it('the S-1 explanation is `out of date`, with its six lines unchanged, and its draft is `superseded` [contract 9.2 "S-1\'s explanation is `out of date`"; job file Task 6]', async () => {
    const old = tasksOf(p, 'comparison_explanation')[1];
    expect(old.id).toBe(s.explanation.id);
    expect(old.status).toBe('out of date');
    expect(linesOf(old)).toEqual(EXPLAIN_S1);
    expect(old.drafts[0].status).toBe('superseded');
  });

  it('`ask` now names S-2, answered [contract 9.3 `ask`]', async () => {
    expect(p.ask).toMatchObject({ snapshotId: s2, label: 'S-2', answered: true });
  });

  it('Ana\'s revision comparison for C reads the text of contract 9.2 and cites [C r1→r2] [contract 9.2]', async () => {
    const rc = tasksOf(p, 'revision_comparison').find((x: any) => x.lines.some((l: any) => l.cites.includes('C r1→r2')));
    expect(rc, 'no revision comparison citing C r1→r2').toBeTruthy();
    expect(linesOf(rc)).toEqual([{ text: REVCMP_C, cites: ['C r1→r2'] }]);
    expect(rc.title).toBe('Revision comparison · C r1 → r2');
  });

  it('Cara\'s completeness check for r1 reads the text of contract 9.2, cites [C r1] and is now `out of date` [contract 9.2]', async () => {
    const checks = tasksOf(await panel(s.cara), 'completeness_check');
    const r1 = checks.find((x: any) => x.lines.some((l: any) => l.cites.includes('C r1')));
    expect(r1.lines[0]).toEqual({ text: CHECK_C_R1, cites: ['C r1'] });
    expect(r1.status).toBe('out of date');
    expect(checks.find((x: any) => x.lines.some((l: any) => l.cites.includes('C r2'))).status).toBe('current');
  });

  it('a second ask about S-2 is refused; asking about the old S-1 is refused as stale [contract 9.1 checks]', async () => {
    const again = await explain(t, s.ana, s2);
    expect([again.status, again.json().error.message]).toEqual([409, 'JARVIS was already asked about S-2']);
    await review(t, s.ana);
    const old = await explain(t, s.ana, s.snapshotId);
    expect(old.status).toBe(409);
    expect((await t.sqlAdmin('select count(*)::int as n from jarvis_requests'))[0].n).toBe(2);
    expect(CASE_1 && ORG.A).toBeTruthy();
  });
});
