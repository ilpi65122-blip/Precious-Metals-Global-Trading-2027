// What the server refuses on `POST /jarvis-api/tasks`: the server, not the worker, decides what a task may say and who it
// is for (design review 3.4 "JARVIS never recommends a supplier, never sends anything"; 4.3 "JARVIS isolation"; BLUEPRINT
// ch. 7 "cited"; m5 job file "Claude decides": "The server refuses a line without a citation, with a citation it was not
// given, or with a ranking or advice word"; contract 9.2 last paragraph, 9.4 `POST /jarvis-api/tasks`).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { playStory } from './m2-helpers.js';
import { type Story, ALL_PERSONAS, ADVICE_WORDS, events, postTask, reviewAndAsk, refused, count, m5Snapshot } from './m5-helpers.js';

describe('refused posts of the worker', () => {
  let t: TestApp; let s: Story; let seq: Record<string, number> = {};
  beforeAll(async () => {
    t = await createTestApp(); s = await playStory(t); await reviewAndAsk(t, s.ana);
    const ev = (await events(t)).events;
    const find = (type: string, letter?: string) => ev.find((e: any) => e.type === type && (!letter || e.context.facts.letter === letter)).seq;
    seq = { rfq: find('rfq.published'), b1: find('quote.submitted', 'B'), b2: find('quote.revised', 'B'), c1: find('quote.submitted', 'C'), explain: find('jarvis.explain.requested'), clock: find('clock.advanced') };
  });
  afterAll(async () => { await t.close(); });

  const line = (text = 'Synthetic test line.', cites: unknown = ['C r1']) => ({ text, cites });
  const many = (n: number) => Array.from({ length: n }, (_, i) => line(`Synthetic test line ${i + 1}.`));

  /** The post answers 422, nothing is written, and "refused posts" goes up by one (contract 9.4). */
  async function refuses(body: () => Record<string, unknown>) {
    const before = await m5Snapshot(t);
    const n = await refused(t);
    const audit = await count(t, 'audit_events');
    const r = await postTask(t, body());
    expect(r.status, r.body).toBe(422);
    expect(await refused(t), 'refused posts').toBe(n + 1);
    const after = await m5Snapshot(t);
    expect({ ...after, jarvis_state: 0 }).toEqual({ ...before, jarvis_state: 0 });
    expect(await count(t, 'audit_events', "action = 'jarvis.task.proposed'")).toBe(0);
    expect(await count(t, 'audit_events')).toBeGreaterThanOrEqual(audit);
  }

  const CASES: Array<[string, () => Record<string, unknown>]> = [
    ['a kind that does not belong to the event: `revision_comparison` for a `quote.submitted` event', () => ({ eventSeq: seq.c1, kind: 'revision_comparison', lines: [line()] })],
    ['a kind that does not belong to the event: `comparison_explanation` for a `quote.revised` event', () => ({ eventSeq: seq.b2, kind: 'comparison_explanation', lines: [line('Synthetic.', ['B r2'])] })],
    ['a kind that does not belong to the event: `completeness_check` for `rfq.published`', () => ({ eventSeq: seq.rfq, kind: 'completeness_check', lines: [line('Synthetic.', ['RFQ-0001'])] })],
    ['a kind that does not belong to the event: `deadline_watch` for `jarvis.explain.requested`', () => ({ eventSeq: seq.explain, kind: 'deadline_watch', lines: [line()] })],
    ['a kind that does not belong to the event: `completeness_check` for `jarvis.explain.requested`', () => ({ eventSeq: seq.explain, kind: 'completeness_check', lines: [line()] })],
    ['an unknown kind (`supplier_ranking`)', () => ({ eventSeq: seq.explain, kind: 'supplier_ranking', lines: [line()] })],
    ['any task for an event that calls for none (`clock.advanced`)', () => ({ eventSeq: seq.clock, kind: 'deadline_watch', lines: [line('Synthetic.', ['RFQ-0001'])] })],
    ['no lines: an empty list', () => ({ eventSeq: seq.c1, kind: 'completeness_check', lines: [] })],
    ['no lines: `lines` left out', () => ({ eventSeq: seq.c1, kind: 'completeness_check' })],
    ['13 lines', () => ({ eventSeq: seq.c1, kind: 'completeness_check', lines: many(13) })],
    ['a line with an empty text', () => ({ eventSeq: seq.c1, kind: 'completeness_check', lines: [line('')] })],
    ['a line of 401 characters', () => ({ eventSeq: seq.c1, kind: 'completeness_check', lines: [line('x'.repeat(401))] })],
    ['a line without a citation: `cites: []`', () => ({ eventSeq: seq.c1, kind: 'completeness_check', lines: [line('Synthetic.', [])] })],
    ['a line without a citation: `cites` left out', () => ({ eventSeq: seq.c1, kind: 'completeness_check', lines: [{ text: 'Synthetic.' }] })],
    ['one cited line and one line without a citation', () => ({ eventSeq: seq.explain, kind: 'comparison_explanation', lines: [line(), line('Synthetic uncited.', [])] })],
    ['a citation outside `context.cites`: "B r2" on C\'s own quote event', () => ({ eventSeq: seq.c1, kind: 'completeness_check', lines: [line('Synthetic.', ['B r2'])] })],
    ['a citation outside `context.cites`: "C r1" next to an allowed one on B\'s quote event', () => ({ eventSeq: seq.b2, kind: 'revision_comparison', lines: [line('Synthetic.', ['B r1→r2', 'C r1'])] })],
    ['a citation outside `context.cites`: "D r1" in an explanation', () => ({ eventSeq: seq.explain, kind: 'comparison_explanation', lines: [line('Synthetic.', ['D r1'])] })],
    ['a citation outside `context.cites`: the superseded "B r1" in an explanation of S-1', () => ({ eventSeq: seq.explain, kind: 'comparison_explanation', lines: [line('Synthetic.', ['B r1'])] })],
    ...ADVICE_WORDS.map((w): [string, () => Record<string, unknown>] => [`a ranking or advice word in a line: "${w}"`, () => ({ eventSeq: seq.explain, kind: 'comparison_explanation', lines: [line(), line(`Synthetic: C is the ${w} here.`, ['B r2', 'C r1'])] })]),
    ['a ranking or advice word in capitals: "BEST"', () => ({ eventSeq: seq.explain, kind: 'comparison_explanation', lines: [line('C has the BEST goods total.', ['C r1'])] })],
    ['an advice word in a supplier\'s completeness check: "recommend"', () => ({ eventSeq: seq.c1, kind: 'completeness_check', lines: [line('We recommend adding freight.')] })],
    ...ADVICE_WORDS.map((w): [string, () => Record<string, unknown>] => [`a ranking or advice word in a draft: "${w}"`, () => ({ eventSeq: seq.explain, kind: 'comparison_explanation', lines: [line()], drafts: [{ cite: 'C r1', body: `Please state freight: you are the ${w} so far.` }] })]),
    ['a draft for a quote without gaps (B r2)', () => ({ eventSeq: seq.explain, kind: 'comparison_explanation', lines: [line()], drafts: [{ cite: 'B r2', body: 'Please state freight.' }] })],
    ['a draft for a revision that is not in the snapshot (C r2)', () => ({ eventSeq: seq.explain, kind: 'comparison_explanation', lines: [line()], drafts: [{ cite: 'C r2', body: 'Please state freight.' }] })],
    ['a draft for the superseded B r1, not in the snapshot', () => ({ eventSeq: seq.explain, kind: 'comparison_explanation', lines: [line()], drafts: [{ cite: 'B r1', body: 'Please state freight.' }] })],
    ['a draft on a task that is not an explanation (`completeness_check`)', () => ({ eventSeq: seq.c1, kind: 'completeness_check', lines: [line()], drafts: [{ cite: 'C r1', body: 'Please state freight.' }] })],
    ['a draft on a `revision_comparison` task', () => ({ eventSeq: seq.b2, kind: 'revision_comparison', lines: [line('Synthetic.', ['B r1→r2'])], drafts: [{ cite: 'B r2', body: 'Please state freight.' }] })],
  ];

  for (const [name, body] of CASES) {
    it(`422, nothing written, "refused posts" + 1: ${name} [contract 9.4 "422 when"]`, async () => { await refuses(body); });
  }

  it('an unknown event → 404, nothing written [contract 9.4 "Unknown event → 404"]', async () => {
    const before = await m5Snapshot(t);
    const r = await postTask(t, { eventSeq: 999999, kind: 'completeness_check', lines: [line()] });
    expect(r.status, r.body).toBe(404);
    expect({ ...(await m5Snapshot(t)), jarvis_state: 0 }).toEqual({ ...before, jarvis_state: 0 });
  });

  it('the operator\'s count shows every refused post, and no task was written by any of them [contract 9.3 `refused`, 9.5 "refused posts"]', async () => {
    const priya = await t.as('priya');
    const j = (await priya.get('/api/tower/jarvis')).json().jarvis;
    expect(j.refused).toBe(CASES.length);
    expect(j.tasks).toBe(0);
    expect((await priya.get('/tower')).body).toContain(`refused posts ${CASES.length}`);
  });

  describe('the server decides the audience', () => {
    let taskId: string;
    it('a task proposed for C\'s `quote.submitted` event is written for Cara, whatever the body says (it names Ana and Ben) [contract 9.4 "The server decides who the task is for"]', async () => {
      const r = await postTask(t, {
        eventSeq: seq.c1, kind: 'completeness_check', lines: [line('Synthetic check of your r1.')],
        audienceUserId: t.personas.ana.userId, audience_user_id: t.personas.ben.userId, audience: 'ben', audienceOrgId: t.personas.ben.orgId, caseId: 'PMGT-2027-999', revisionId: s.b2.revisionId,
      });
      expect(r.status, r.body).toBe(200);
      expect(r.json().created).toBe(true);
      taskId = r.json().taskId;
      const [row] = await t.sqlAdmin('select audience_user_id, audience_org_id, revision_id, case_id from jarvis_tasks where id = $1', [taskId]);
      expect(row).toEqual({ audience_user_id: t.personas.cara.userId, audience_org_id: t.personas.cara.orgId, revision_id: s.c1.revisionId, case_id: 'PMGT-2027-001' });
    });

    it('Cara reads that task [contract 9.3 `GET /api/jarvis/tasks/:id`]', async () => {
      const r = await s.cara.get(`/api/jarvis/tasks/${taskId}`);
      expect(r.status, r.body).toBe(200);
      expect(r.json().task.lines[0].text).toBe('Synthetic check of your r1.');
    });

    for (const p of ALL_PERSONAS.filter((x) => x !== 'cara')) {
      it(`${p} cannot read that task: 404 [contract 9.3 "anyone else → 404"]`, async () => {
        const r = await (await t.as(p)).get(`/api/jarvis/tasks/${taskId}`);
        expect(r.status).toBe(404);
        expect(r.body).not.toContain('Synthetic check');
      });
    }

    it('an explanation proposed for the explain event is written for Ana, the buyer who asked, and its draft is addressed to Cara with Ana as reviewer [contract 9.2]', async () => {
      const r = await postTask(t, { eventSeq: seq.explain, kind: 'comparison_explanation', lines: [line('Synthetic explanation.', ['B r2', 'C r1'])], drafts: [{ cite: 'C r1', body: 'Synthetic draft: please state freight.', reviewerUserId: t.personas.ben.userId, audienceUserId: t.personas.ben.userId }] });
      expect(r.status, r.body).toBe(200);
      expect((await t.sqlAdmin('select audience_user_id from jarvis_tasks where id = $1', [r.json().taskId]))[0].audience_user_id).toBe(t.personas.ana.userId);
      expect(await t.sqlAdmin('select reviewer_user_id, audience_user_id from jarvis_drafts')).toEqual([{ reviewer_user_id: t.personas.ana.userId, audience_user_id: t.personas.cara.userId }]);
    });
  });
});
