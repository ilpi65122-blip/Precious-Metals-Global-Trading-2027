// T17 JARVIS paused or never run: all five steps of the demo story still work by hand; an "Ask JARVIS" waits and is
// answered after resume (design review part 5 T17 and row m5 "JARVIS off → rest works"; 4.4 `jarvis.paused` / `resumed`
// "worker stops reading / catches up from cursor"; m5 job file Task 7; contract 9.1 pause / resume, 9.4 "paused").
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { CASE_1, ok, playStory } from './m2-helpers.js';
import { REASON, correct, buyerCase } from './m3-helpers.js';
import { roomAct, openRoom, readRoom, MSG_ANA, MSG_CARA, CLOSE_REASON } from './m4-helpers.js';
import { type Story, EXPLAIN_S1, DRAFT_TEXT, jvAct, pause, panel, tasksOf, linesOf, events, postTask, ackEvent, reviewAndAsk, caraR2, count, explain, previewOf } from './m5-helpers.js';
import { review } from './m4-helpers.js';

for (const mode of ['paused', 'never run'] as const) {
  describe(`T17 the whole demo story by hand while JARVIS is ${mode}`, () => {
    let t: TestApp; let s: Story; let priya: Client;
    beforeAll(async () => { t = await createTestApp(); if (mode === 'paused') priya = await pause(t); });
    afterAll(async () => { await t.close(); });

    it(`steps 1 and 2: publish and quote (B r1, B r2, C r1 with three gaps) work; JARVIS reads "${mode === 'paused' ? 'paused' : 'offline'}" [T17; job file Task 7]`, async () => {
      s = await playStory(t);
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Quotes under review', gaps: 3 });
      expect((await panel(s.ana)).jarvis).toBe(mode === 'paused' ? 'paused' : 'offline');
      expect((await panel(s.ana)).tasks).toEqual([]);
    });

    it('step 3: the review (S-1) works [T17]', async () => {
      const r = await review(t, s.ana);
      expect(r).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('step 4 by hand: `correction.request` on C r1 works; Cara reads the reason and one notification preview [T17 "correction by `correction.request`"; contract 9 "a correction request also writes one notification preview"]', async () => {
      const r = (await ok(correct(t, s.ana, s.c1.revisionId))).result;
      expect(r.quoteStatus).toBe('correction_requested');
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Correction requested', responsible: 'Cara (C)', nextAction: 'Submit revised quote' });
      expect((await s.cara.get('/api/jarvis/queue')).json().previews.map((p: any) => p.body)).toEqual([previewOf(REASON)]);
    });

    it('step 5: Cara revises (r2) and the case is "Revised quote under review" [T17]', async () => {
      expect((await caraR2(s.cara)).result.revisionNo).toBe(2);
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Revised quote under review', gaps: 0 });
    });

    it('`room.open` with C works; messages from both sides and the close work [T17 "`room.open`, messages, close"]', async () => {
      await openRoom(t, s, 'C');
      await ok(roomAct(s.ana, 'room.message.post', { body: MSG_ANA }));
      await ok(roomAct(s.cara, 'room.message.post', { body: MSG_CARA }));
      expect((await readRoom(s.cara)).room.messages.map((m: any) => m.body)).toEqual([MSG_ANA, MSG_CARA]);
      expect((await ok(roomAct(s.ana, 'room.close', { reason: CLOSE_REASON }))).result.status).toBe('Closed');
      expect((await buyerCase(s.ana)).case.status).toBe('Closed');
    });

    it('JARVIS wrote nothing in all that: no task, no draft, no acknowledgement [T17]', async () => {
      for (const table of ['jarvis_tasks', 'jarvis_drafts', 'jarvis_event_acks']) expect(await count(t, table), table).toBe(0);
    });

    if (mode === 'paused') {
      it('the tower shows `paused` and the events waiting behind [contract 9.3 `GET /api/tower/jarvis`]', async () => {
        const j = (await priya.get('/api/tower/jarvis')).json().jarvis;
        expect(j.state).toBe('paused');
        expect(j.eventsBehind).toBeGreaterThan(10);
        expect(j.tasks).toBe(0);
      });
      it('after `jarvis.resume` and a pass the worker catches up from where it stopped: tasks for the whole story, events behind 0 [T17; design review 4.4 "catches up from cursor"]', async () => {
        await ok(jvAct(priya, 'jarvis.resume'));
        for (let i = 0; i < 5; i++) if ((await t.jarvis.tick()).events === 0) break;
        const j = (await priya.get('/api/tower/jarvis')).json().jarvis;
        expect(j).toMatchObject({ state: 'online', eventsBehind: 0, refused: 0 });
        expect(await count(t, 'jarvis_tasks', "kind = 'revision_comparison'")).toBe(2);
        expect(await count(t, 'jarvis_tasks', "kind = 'completeness_check'")).toBe(4);
      });
    }
  });
}

describe('T17 while paused: the worker gets nothing, and "Ask JARVIS" waits', () => {
  let t: TestApp; let s: Story; let priya: Client; let snapshotId: string; let seqs: number[];
  beforeAll(async () => {
    t = await createTestApp(); s = await playStory(t);
    seqs = (await events(t)).events.map((e: any) => e.seq);
    priya = await pause(t);
  });
  afterAll(async () => { await t.close(); });

  it('`GET /jarvis-api/events` gives `paused: true` and no events [T17; contract 9.4]', async () => {
    expect(await events(t)).toEqual({ paused: true, events: [] });
  });

  it('a pass of the worker while paused reads and proposes nothing [T17]', async () => {
    expect(await t.jarvis.tick()).toMatchObject({ paused: true, events: 0, proposed: 0 });
    expect(await count(t, 'jarvis_tasks')).toBe(0);
  });

  it('`POST /jarvis-api/tasks` while paused → 409, nothing written [T17; contract 9.4 "paused → 409"]', async () => {
    const r = await postTask(t, { eventSeq: seqs[1], kind: 'deadline_watch', lines: [{ text: 'Synthetic.', cites: ['RFQ-0001'] }] });
    expect(r.status, r.body).toBe(409);
    expect(await count(t, 'jarvis_tasks')).toBe(0);
  });

  it('`POST /jarvis-api/events/:seq/ack` while paused → 409, nothing acknowledged [T17; contract 9.4]', async () => {
    expect((await ackEvent(t, seqs[0])).status).toBe(409);
    expect(await count(t, 'jarvis_event_acks')).toBe(0);
  });

  it('`jarvis.explain.request` is accepted while paused; the panel reads `paused`, asked and not answered [T17; job file Task 7 "an Ask JARVIS waits"]', async () => {
    snapshotId = await review(t, s.ana);
    const r = await ok(explain(t, s.ana, snapshotId));
    expect(r.result).toMatchObject({ caseId: CASE_1, snapshotId, label: 'S-1' });
    const p = await panel(s.ana);
    expect(p.jarvis).toBe('paused');
    expect(p.ask).toEqual({ snapshotId, label: 'S-1', asked: 'D1 11:30', answered: false });
    expect(tasksOf(p, 'comparison_explanation')).toEqual([]);
  });

  it('the buyer\'s page shows the waiting line `jv-waiting` "Asked about S-1 at D1 11:30" and the state `paused` [contract 9.5]', async () => {
    const html = (await s.ana.get(`/cases/${CASE_1}`)).body;
    expect(html).toContain('data-testid="jv-waiting"');
    expect(html).toContain('Asked about S-1 at D1 11:30');
    expect(html).toMatch(/data-testid="jv-state">paused/);
    expect(html).not.toContain('data-testid="jv-ask"');
  });

  it('the correction by hand still works while the ask waits [T17]', async () => {
    await ok(correct(t, s.ana, s.c1.revisionId));
    expect((await buyerCase(s.ana)).case.status).toBe('Correction requested');
  });

  it('after `jarvis.resume` and a pass the waiting answer appears: the six lines of S-1; no pending draft is offered for the returned quote [T17; job file Task 7 "the waiting answer appears"]', async () => {
    await ok(jvAct(priya, 'jarvis.resume'));
    expect((await events(t)).paused).toBe(false);
    for (let i = 0; i < 5; i++) if ((await t.jarvis.tick()).events === 0) break;
    const p = await panel(s.ana);
    expect(p.jarvis).toBe('online');
    expect(p.ask).toMatchObject({ label: 'S-1', answered: true });
    const ex = tasksOf(p, 'comparison_explanation');
    expect(ex.length).toBe(1);
    expect(linesOf(ex[0])).toEqual(EXPLAIN_S1);
    expect(ex[0].drafts.filter((d: any) => d.status === 'pending')).toEqual([]);
    expect(DRAFT_TEXT.length).toBeGreaterThan(0);
  });

  it('the events that waited were all read: 5 story tasks and the explanation, nothing refused [T17]', async () => {
    expect((await events(t)).events).toEqual([]);
    expect(await count(t, 'jarvis_tasks')).toBe(6);
    expect((await priya.get('/api/tower/jarvis')).json().jarvis).toMatchObject({ eventsBehind: 0, refused: 0 });
  });

  it('pause, ask about a new review, resume: the second answer also waits and then appears [T17]', async () => {
    await ok(jvAct(priya, 'jarvis.pause'));
    await caraR2(s.cara);
    const s2 = await reviewAndAsk(t, s.ana);
    expect((await panel(s.ana)).ask).toMatchObject({ snapshotId: s2, label: 'S-2', answered: false });
    await ok(jvAct(priya, 'jarvis.resume'));
    await t.jarvis.tick();
    expect((await panel(s.ana)).ask).toMatchObject({ label: 'S-2', answered: true });
  });
});
