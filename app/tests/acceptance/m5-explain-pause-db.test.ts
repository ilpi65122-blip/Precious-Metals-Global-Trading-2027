// `jarvis.explain.request` (needs a current snapshot, once per snapshot), `jarvis.pause` / `jarvis.resume` (operator only,
// once), and the database rules of the JARVIS tables (design review 3.4 "Step 4"; 4.1 rows "JARVIS: explanation…",
// "Pause/resume JARVIS"; 4.3 "JARVIS isolation"; 4.4 `jarvis.paused` / `resumed`; m5 job file "Claude decides": "JARVIS
// answers only when asked, once per reviewed comparison", "A decided draft is final"; contract 9.1; data model m5).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { expectError } from './helpers.js';
import { CASE_1, B_R1, ok, act, openCase, supplierAct, caseVersion, expectOneDenied, expectDbRefuses } from './m2-helpers.js';
import { expectMessage } from './m3-helpers.js';
import { review } from './m4-helpers.js';
import { type Story, type Asked, ALL_PERSONAS, DEAD_ID, EDITED, jarvisStory, askedStory, explain, jvAct, count, expectNoWrite, decideNow, events, panel } from './m5-helpers.js';

describe('jarvis.explain.request', () => {
  let t: TestApp; let s: Story; let s1: string;
  beforeAll(async () => { t = await createTestApp(); s = await jarvisStory(t); });
  afterAll(async () => { await t.close(); });

  it('before a review `ask` is null: there is nothing to ask about [contract 9.3 "null when the comparison is not reviewed"]', async () => {
    expect((await panel(s.ana)).ask).toBeNull();
  });
  it('without `snapshotId` → 422 "snapshotId is required: mark the comparison as reviewed first" [contract 9.1 checks]', async () => {
    await expectNoWrite(t, async () => expectMessage(await explain(t, s.ana, undefined), 422, 'snapshotId is required: mark the comparison as reviewed first', 'invalid_input'));
  });
  for (const bad of ['not-an-id', 42, '']) {
    it(`a \`snapshotId\` that is not an id (${JSON.stringify(bad)}) → 422, nothing written [contract 9.1 "missing or not an id"]`, async () => {
      await expectNoWrite(t, async () => { const r = await explain(t, s.ana, bad); expect(r.status, r.body).toBe(422); });
    });
  }
  it('a snapshot id that is not on this case → 404 [contract 9.1 "snapshot not on this case → 404"]', async () => {
    s1 = await review(t, s.ana);
    await expectNoWrite(t, async () => expectError(await explain(t, s.ana, DEAD_ID), 404));
  });
  it('a stale case version → 409 `stale_version`, nothing written [contract 9.1 "case version, required"; 2.2]', async () => {
    await expectNoWrite(t, async () => {
      const r = await act(s.ana, 'jarvis.explain.request', { caseId: CASE_1, expectedVersion: (await caseVersion(t)) - 1, payload: { snapshotId: s1 } });
      expect([r.status, r.json().error.code]).toEqual([409, 'stale_version']);
    });
  });
  it('without `expectedVersion` → 422 [contract 9.1 "required"]', async () => {
    await expectNoWrite(t, async () => { expect((await act(s.ana, 'jarvis.explain.request', { caseId: CASE_1, payload: { snapshotId: s1 } })).status).toBe(422); });
  });
  it('with the current snapshot: 200 `{ caseId, status, snapshotId, label: "S-1" }`, one `jarvis_requests` row by Ana, case version + 1 [contract 9.1 effect and results]', async () => {
    const v = await caseVersion(t);
    const r = await ok(explain(t, s.ana, s1, { idempotencyKey: 'syn-ask-1' }));
    expect(r.result).toEqual({ caseId: CASE_1, status: 'Quotes under review', snapshotId: s1, label: 'S-1' });
    expect(r.caseVersion).toBe(v + 1);
    expect(await t.sqlAdmin('select snapshot_id, case_id, requested_by, requested_org_id from jarvis_requests')).toEqual([{ snapshot_id: s1, case_id: CASE_1, requested_by: t.personas.ana.userId, requested_org_id: t.personas.ana.orgId }]);
  });
  it('the same idempotency key and payload give the stored answer: no second row, audit or outbox event [contract 2.3]', async () => {
    const audits = await count(t, 'audit_events'); const outbox = await count(t, 'outbox_events');
    const r = await act(s.ana, 'jarvis.explain.request', { caseId: CASE_1, expectedVersion: (await caseVersion(t)) - 1, payload: { snapshotId: s1 }, idempotencyKey: 'syn-ask-1' });
    expect(r.status, r.body).toBe(200);
    expect(r.json().result.label).toBe('S-1');
    expect([await count(t, 'jarvis_requests'), await count(t, 'audit_events'), await count(t, 'outbox_events')]).toEqual([1, audits, outbox]);
  });
  it('the same idempotency key with another payload → 409 `idempotency_conflict` [contract 2.3]', async () => {
    const r = await explain(t, s.ana, DEAD_ID, { idempotencyKey: 'syn-ask-1' });
    expect([r.status, r.json().error.code]).toEqual([409, 'idempotency_conflict']);
  });
  it('asking twice → 409 "JARVIS was already asked about S-1", one denied audit event, no outbox [contract 9.1 "asked before"]', async () => {
    await expectOneDenied(t, () => explain(t, s.ana, s1), 409, 'JARVIS was already asked about S-1', 'invalid_state');
    expect(await count(t, 'jarvis_requests')).toBe(1);
  });
  it('the database keeps one request per snapshot [data model `jarvis_requests` "snapshot_id PK"]', async () => {
    await expectDbRefuses(t, 'insert into jarvis_requests select * from jarvis_requests');
  });
  it('after a quote changes (B r3) the old snapshot is refused: 409 "A quote changed since you reviewed it" [contract 9.1 "its set is not the live set"]', async () => {
    const t2s = await review(t, s.ana); // same set: S-1 again
    expect(t2s).toBe(s1);
    await ok(supplierAct(s.ben, 'quote.revise', { ...B_R1, unitPrice: '49.75', freight: '120.00' }));
    expect((await panel(s.ana)).ask).toBeNull();
    await expectNoWrite(t, async () => expectMessage(await explain(t, s.ana, s1), 409, 'A quote changed since you reviewed it'));
  });
  it('a new review (S-2) can be asked about once [job file "once per reviewed comparison"]', async () => {
    const s2 = await review(t, s.ana);
    expect((await ok(explain(t, s.ana, s2))).result.label).toBe('S-2');
    expectMessage(await explain(t, s.ana, s2), 409, 'JARVIS was already asked about S-2');
  });
});

describe('jarvis.pause and jarvis.resume', () => {
  let t: TestApp; let priya: Client;
  beforeAll(async () => { t = await createTestApp(); priya = await t.as('priya'); });
  afterAll(async () => { await t.close(); });
  const paused = async () => (await t.sqlAdmin('select paused from jarvis_state'))[0].paused;

  it('resume while running → 409 "JARVIS is not paused" [contract 9.1]', async () => {
    await expectOneDenied(t, () => jvAct(priya, 'jarvis.resume'), 409, 'JARVIS is not paused', 'invalid_state');
  });
  for (const p of ALL_PERSONAS.filter((x) => x !== 'priya')) {
    it(`${p} has no grant: jarvis.pause → 403, not paused [contract 9.1 "Anyone without the grant → 403"]`, async () => {
      const c = await t.as(p);
      await expectOneDenied(t, () => jvAct(c, 'jarvis.pause'), 403, undefined, 'forbidden');
      expect(await paused()).toBe(false);
    });
  }
  it('Priya pauses with no reason: `{ paused: true }`, outbox `jarvis.paused`, no case touched [contract 9.1; job file "Pause needs no reason"]', async () => {
    const r = await ok(jvAct(priya, 'jarvis.pause'));
    expect(r.result).toEqual({ paused: true });
    expect(r.caseId).toBeNull();
    expect((await t.sqlAdmin('select type, case_id from outbox_events order by seq desc limit 1'))[0]).toEqual({ type: 'jarvis.paused', case_id: null });
    expect((await t.sqlAdmin('select paused, paused_by from jarvis_state'))[0]).toEqual({ paused: true, paused_by: t.personas.priya.userId });
    expect((await events(t)).paused).toBe(true);
  });
  it('pause twice → 409 "JARVIS is already paused" [contract 9.1]', async () => {
    await expectOneDenied(t, () => jvAct(priya, 'jarvis.pause'), 409, 'JARVIS is already paused', 'invalid_state');
  });
  for (const p of ALL_PERSONAS.filter((x) => x !== 'priya')) {
    it(`${p} has no grant: jarvis.resume → 403, still paused [contract 9.1]`, async () => {
      const c = await t.as(p);
      await expectOneDenied(t, () => jvAct(c, 'jarvis.resume'), 403, undefined, 'forbidden');
      expect(await paused()).toBe(true);
    });
  }
  it('signed out: pause and resume → 404 [contract 2.2 "not signed in"]', async () => {
    for (const a of ['jarvis.pause', 'jarvis.resume'] as const) expect((await jvAct(t.anonymous(), a)).status).toBe(404);
    expect(await paused()).toBe(true);
  });
  it('Priya resumes: `{ paused: false }`, outbox `jarvis.resumed`; resume twice → 409 "JARVIS is not paused" [contract 9.1]', async () => {
    expect((await ok(jvAct(priya, 'jarvis.resume'))).result).toEqual({ paused: false });
    expect((await t.sqlAdmin('select type from outbox_events order by seq desc limit 1'))[0].type).toBe('jarvis.resumed');
    expectMessage(await jvAct(priya, 'jarvis.resume'), 409, 'JARVIS is not paused');
    expect((await events(t)).paused).toBe(false);
  });
});

describe('database rules of the JARVIS tables', () => {
  let t: TestApp; let s: Asked; let ben: string; let ana: string;
  beforeAll(async () => { t = await createTestApp(); s = await askedStory(t); ben = t.personas.ben.userId; ana = t.personas.ana.userId; });
  afterAll(async () => { await t.close(); });

  const RULES: Array<[string, string, () => unknown[]]> = [
    ['a task cannot be updated (lines)', "update jarvis_tasks set lines = '[]'::jsonb where id = $1", () => [s.explanation.id]],
    ['a task cannot be given to another person', 'update jarvis_tasks set audience_user_id = $2 where id = $1', () => [s.explanation.id, ben]],
    ['a task cannot be deleted', 'delete from jarvis_tasks where id = $1 and not exists (select 1 from jarvis_drafts where task_id = $1)', () => [(s as any).rcId]],
    ['a task with a draft cannot be deleted', 'delete from jarvis_tasks where id = $1', () => [s.explanation.id]],
    ['the tasks cannot be truncated', 'truncate jarvis_tasks cascade', () => []],
    ['a draft\'s decision by someone other than the named reviewer is refused (reject by Ben)', "update jarvis_drafts set status = 'rejected', decided_by = $2, decided_at = now() where id = $1", () => [s.draftId, ben]],
    ['a draft cannot be approved without a correction id', "update jarvis_drafts set status = 'approved', final_body = body, decided_by = $2, decided_at = now() where id = $1", () => [s.draftId, ana]],
    ['a pending draft\'s text cannot be changed', "update jarvis_drafts set body = 'SYN changed' where id = $1", () => [s.draftId]],
    ['a pending draft\'s reviewer cannot be changed', 'update jarvis_drafts set reviewer_user_id = $2 where id = $1', () => [s.draftId, ben]],
    ['a pending draft cannot be re-addressed', 'update jarvis_drafts set audience_user_id = $2 where id = $1', () => [s.draftId, ben]],
    ['a draft needs a reviewer', 'update jarvis_drafts set reviewer_user_id = null where id = $1', () => [s.draftId]],
    ['a second draft of the same task to the same person is refused', 'insert into jarvis_drafts (id, task_id, case_id, revision_id, reviewer_user_id, reviewer_org_id, audience_user_id, audience_org_id, body, status) select gen_random_uuid(), task_id, case_id, revision_id, reviewer_user_id, reviewer_org_id, audience_user_id, audience_org_id, body, status from jarvis_drafts where id = $1', () => [s.draftId]],
  ];
  it('setup: Ana\'s revision comparison has no draft', async () => {
    (s as any).rcId = (await t.sqlAdmin("select id from jarvis_tasks where kind = 'revision_comparison'"))[0].id;
    expect((s as any).rcId).toBeTruthy();
  });
  for (const [name, sql, params] of RULES) {
    it(`the database refuses: ${name} [data model m5; design review 4.3 "JARVIS isolation"]`, async () => {
      await expectDbRefuses(t, sql, params());
      expect(await count(t, 'jarvis_tasks')).toBe(6);
      expect((await t.sqlAdmin('select status, body, reviewer_user_id, audience_user_id from jarvis_drafts'))).toEqual([{ status: 'pending', body: s.draft.body, reviewer_user_id: ana, audience_user_id: t.personas.cara.userId }]);
    });
  }

  describe('after the decision', () => {
    beforeAll(async () => { await ok(decideNow(t, s.ana, 'approve', s.draftId, EDITED)); });
    const DECIDED: Array<[string, string]> = [
      ['a decided draft cannot go back to pending', "update jarvis_drafts set status = 'pending', final_body = null, correction_id = null, decided_at = null, decided_by = null where id = $1"],
      ['a decided draft cannot be changed to rejected', "update jarvis_drafts set status = 'rejected', correction_id = null where id = $1"],
      ['a decided draft\'s final text cannot be changed', "update jarvis_drafts set final_body = 'SYN changed' where id = $1"],
      ['a decided draft cannot be deleted', 'delete from jarvis_drafts where id = $1'],
    ];
    for (const [name, sql] of DECIDED) {
      it(`the database refuses: ${name} [contract 9.2 "A decided draft is final"; data model "only the decision can be written, once"]`, async () => {
        await expectDbRefuses(t, sql, [s.draftId]);
        expect((await t.sqlAdmin('select status, final_body from jarvis_drafts'))[0]).toEqual({ status: 'approved', final_body: EDITED });
      });
    }
    it('the database refuses: a notification preview cannot be changed or deleted [data model `notification_previews` "Append-only"]', async () => {
      await expectDbRefuses(t, "update notification_previews set body = 'SYN changed'");
      await expectDbRefuses(t, 'delete from notification_previews');
      expect(await count(t, 'notification_previews', 'body like $1', [`%${EDITED}%`])).toBe(1);
    });
  });
});

describe('jarvis.explain.request outside the review states', () => {
  it('on a case in `Draft` → 409: the action is only possible in the three review states [contract 9.1 "From"]', async () => {
    const t2 = await createTestApp(); // its own describe: no other test database is open now
    try {
      const ana = await openCase(t2);
      const r = await act(ana, 'jarvis.explain.request', { caseId: CASE_1, expectedVersion: 1, payload: { snapshotId: DEAD_ID } });
      expect([r.status, r.json().error.code]).toEqual([409, 'invalid_state']);
      expect(await count(t2, 'jarvis_requests')).toBe(0);
    } finally { await t2.close(); }
  });
});
