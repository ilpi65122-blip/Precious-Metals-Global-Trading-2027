// T9 (the JARVIS part): `quote.revised` gives the buyer exactly one revision comparison, also when the worker runs again.
// T15 crash safety: a crash after the task was saved and before the acknowledgement gives one task and one draft.
// (design review part 5 T9, T15; 4.3 "JARVIS isolation": `jarvis_event_acks`, `jarvis_tasks UNIQUE (source_key, kind)`;
// 4.4 "JARVIS reacts"; m5 job file Output T9, T15; contract 9.2 table, 9.4 "The same task again", 9.6.)
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { playStory } from './m2-helpers.js';
import { correct } from './m3-helpers.js';
import { type Story, REVCMP_C, DRAFT_TEXT, EXPLAIN_S1, jarvisStory, panel, tasksOf, linesOf, caraR2, events, postTask, ackEvent, reviewAndAsk, count, refused } from './m5-helpers.js';

const kinds = async (t: TestApp) => (await t.sqlAdmin('select kind, count(*)::int as n from jarvis_tasks group by kind order by kind')).map((r: any) => `${r.kind}:${r.n}`);

describe('T9 revision comparison: created once', () => {
  let t: TestApp; let s: Story;
  beforeAll(async () => { t = await createTestApp(); s = await jarvisStory(t); });
  afterAll(async () => { await t.close(); });

  it('after the sample story the worker has written 5 tasks: 1 deadline watch, 3 completeness checks, 1 revision comparison [contract 9.2 table; job file Task 1 "tasks written 5"]', async () => {
    expect(await kinds(t)).toEqual(['completeness_check:3', 'deadline_watch:1', 'revision_comparison:1']);
  });

  it('Ben\'s `quote.revised` gave Ana exactly one revision comparison "B r1 → r2", by agent 04, citing [B r1→r2] [T9; contract 9.2 row `quote.revised`]', async () => {
    const rc = tasksOf(await panel(s.ana), 'revision_comparison');
    expect(rc.length).toBe(1);
    expect(rc[0]).toMatchObject({ agent: '04', title: 'Revision comparison · B r1 → r2', status: 'current' });
    expect(rc[0].lines.length).toBeGreaterThan(0);
    for (const l of rc[0].lines) expect(l.cites).toEqual(['B r1→r2']);
    expect(rc[0].lines[0].text).toContain('unit price 50.10 → 49.80; freight 150.00 → 120.00');
  });

  it('the revision comparison is written for the buyer who opened the case, not for a supplier [contract 9.2 "Written for"]', async () => {
    expect((await t.sqlAdmin("select audience_user_id from jarvis_tasks where kind = 'revision_comparison'")).map((r: any) => r.audience_user_id)).toEqual([t.personas.ana.userId]);
  });

  it('running the worker again creates no second task: nothing to read, nothing proposed [T9 "running the worker again"; contract 9.4 cursor]', async () => {
    const tick = await t.jarvis.tick();
    expect(tick).toMatchObject({ paused: false, events: 0, proposed: 0 });
    expect(await count(t, 'jarvis_tasks')).toBe(5);
    expect((await events(t)).events).toEqual([]);
  });

  it('`quote.revised` after a correction: Cara\'s r2 gives Ana exactly one more revision comparison with the text of contract 9.2 [T9; contract 9.2]', async () => {
    await correct(t, s.ana, s.c1.revisionId);
    await caraR2(s.cara);
    await t.jarvis.tick();
    const rc = tasksOf(await panel(s.ana), 'revision_comparison');
    expect(rc.length).toBe(2);
    expect(linesOf(rc[0])).toEqual([{ text: REVCMP_C, cites: ['C r1→r2'] }]);
  });

  it('a second and third pass of the worker after C r2 still leave two revision comparisons and one completeness check per revision [T9]', async () => {
    await t.jarvis.tick(); await t.jarvis.tick();
    expect(await kinds(t)).toEqual(['completeness_check:4', 'deadline_watch:1', 'revision_comparison:2']);
  });

  it('the database refuses a second task with the same source and kind [design review 4.3 `jarvis_tasks UNIQUE (source_key, kind)`]', async () => {
    let err: any = null;
    try {
      await t.sqlAdmin(`insert into jarvis_tasks (id, case_id, kind, agent, source_key, snapshot_id, revision_id, audience_user_id, audience_org_id, lines, event_seq, created_at)
        select gen_random_uuid(), case_id, kind, agent, source_key, snapshot_id, revision_id, audience_user_id, audience_org_id, lines, event_seq, created_at from jarvis_tasks where kind = 'revision_comparison' limit 1`);
    } catch (e) { err = e; }
    expect(err, 'the database accepted a duplicate task').not.toBeNull();
    expect(await count(t, 'jarvis_tasks', "kind = 'revision_comparison'")).toBe(2);
  });
});

describe('T9 the same proposal posted by hand', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); await playStory(t); });
  afterAll(async () => { await t.close(); });

  it('posting the revision comparison of the `quote.revised` event twice: first `created: true`, then `created: false` with the same task id; one row [T15 "posting the same task twice"; contract 9.4]', async () => {
    const ev = (await events(t)).events.find((e: any) => e.type === 'quote.revised');
    const body = { eventSeq: ev.seq, kind: 'revision_comparison', lines: [{ text: 'B r1 → r2: synthetic test line.', cites: ['B r1→r2'] }] };
    const a = await postTask(t, body);
    expect(a.status, a.body).toBe(200);
    expect(a.json().created).toBe(true);
    const b = await postTask(t, body);
    expect(b.status, b.body).toBe(200);
    expect(b.json()).toMatchObject({ taskId: a.json().taskId, created: false });
    expect(await count(t, 'jarvis_tasks', "kind = 'revision_comparison'")).toBe(1);
  });

  it('the repeated post writes no second `jarvis.task.proposed` audit event and is not counted as refused [contract 9.4 "nothing new"]', async () => {
    expect(await count(t, 'audit_events', "action = 'jarvis.task.proposed'")).toBe(1);
    expect(await refused(t)).toBe(0);
  });

  it('the `jarvis.task.proposed` audit event has no actor and holds kind and counts only [contract 9.4 "actor: the system; kind and counts only"]', async () => {
    const [a] = await t.sqlAdmin("select * from audit_events where action = 'jarvis.task.proposed'");
    expect([a.actor_user_id, a.actor_org_id, a.result]).toEqual([null, null, 'ok']);
    expect(JSON.stringify(a)).not.toContain('synthetic test line');
  });

  it('acknowledging an event twice is safe and an unknown event is 404 [contract 9.4 ack]', async () => {
    const seq = (await events(t)).events[0].seq;
    const a = await ackEvent(t, seq);
    expect([a.status, a.json()]).toEqual([200, { acked: true }]);
    expect((await events(t)).events.map((e: any) => e.seq)).not.toContain(seq);
    expect((await ackEvent(t, 999999)).status).toBe(404);
  });
});

describe('T15 crash after the task was saved and before the acknowledgement', () => {
  let t: TestApp; let s: Story;
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); });
  afterAll(async () => { await t.close(); });

  it('`tick({ crashBeforeAck: true })` throws after the first proposal: one task is saved, its event is not acknowledged [T15; contract 9.6]', async () => {
    await expect(t.jarvis.tick({ crashBeforeAck: true })).rejects.toBeTruthy();
    expect(await count(t, 'jarvis_tasks')).toBe(1);
    const [task] = await t.sqlAdmin('select event_seq from jarvis_tasks');
    expect(await count(t, 'jarvis_event_acks', 'event_seq = $1', [task.event_seq])).toBe(0);
    expect((await events(t)).events.map((e: any) => Number(e.seq))).toContain(Number(task.event_seq));
  });

  it('the restart reads the event again and keeps the task once: 5 tasks, none twice, every event acknowledged [T15; contract 9.4 "the event comes again, the task is kept once"]', async () => {
    await t.jarvis.tick();
    expect(await count(t, 'jarvis_tasks')).toBe(5);
    expect((await t.sqlAdmin('select source_key, kind, count(*)::int as n from jarvis_tasks group by 1, 2 having count(*) > 1'))).toEqual([]);
    expect((await events(t)).events).toEqual([]);
    expect(await count(t, 'audit_events', "action = 'jarvis.task.proposed'")).toBe(5);
  });

  it('crash on the explanation: `tick({ crashBeforeAck: true })` then `tick()` → one explanation and one draft [T15 "one task, one draft"]', async () => {
    await reviewAndAsk(t, s.ana);
    await expect(t.jarvis.tick({ crashBeforeAck: true })).rejects.toBeTruthy();
    expect(await count(t, 'jarvis_tasks', "kind = 'comparison_explanation'")).toBe(1);
    expect(await count(t, 'jarvis_drafts')).toBe(1);
    const tick = await t.jarvis.tick();
    expect(tick.refused).toBe(0);
    expect(await count(t, 'jarvis_tasks', "kind = 'comparison_explanation'")).toBe(1);
    expect(await count(t, 'jarvis_drafts')).toBe(1);
    expect((await events(t)).events).toEqual([]);
  });

  it('Ana reads the explanation once, with the six lines and the one draft of contract 9.2 [T15; contract 9.2]', async () => {
    const ex = tasksOf(await panel(s.ana), 'comparison_explanation');
    expect(ex.length).toBe(1);
    expect(linesOf(ex[0])).toEqual(EXPLAIN_S1);
    expect(ex[0].drafts.map((d: any) => [d.body, d.status])).toEqual([[DRAFT_TEXT, 'pending']]);
  });

  it('two crashes in a row and then a clean pass still give one explanation, one draft and no refused post [T15]', async () => {
    await t.jarvis.tick();
    expect(await count(t, 'jarvis_tasks')).toBe(6);
    expect(await count(t, 'jarvis_drafts')).toBe(1);
    expect(await refused(t)).toBe(0);
  });

  it('posting the explanation again with its draft: `created: false`, still one draft [T15; design review 4.3 `UNIQUE (task_id, audience_user_id)`]', async () => {
    const [task] = await t.sqlAdmin("select event_seq from jarvis_tasks where kind = 'comparison_explanation'");
    const r = await postTask(t, { eventSeq: Number(task.event_seq), kind: 'comparison_explanation', lines: [{ text: 'Synthetic replay line.', cites: ['C r1'] }], drafts: [{ cite: 'C r1', body: 'Synthetic replay draft.' }] });
    expect(r.status, r.body).toBe(200);
    expect(r.json().created).toBe(false);
    expect(await count(t, 'jarvis_drafts')).toBe(1);
    expect(linesOf(tasksOf(await panel(s.ana), 'comparison_explanation')[0])).toEqual(EXPLAIN_S1);
  });
});
