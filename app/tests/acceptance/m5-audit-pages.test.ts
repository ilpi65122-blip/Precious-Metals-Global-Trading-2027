// One audit event and one outbox event per successful JARVIS action, with no task, draft or reason text in them; the desk's
// queue line and the panel's markers; no ranking or advice word on a page; a correction by hand writes one notification
// preview (design review 3.4 "Step 4" sketch and the trade desk's "JARVIS queue"; 4.3 "Audit + outbox atomic"; 4.4
// "Preview notification"; A8; BLUEPRINT ch. 6 "no ranking", ch. 7; m5 job file Task 1 to 6; contract 9.1 last paragraph,
// 9.3 queue, 9.5).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, ok, caseVersion, auditCounts, expectOneOk } from './m2-helpers.js';
import { REASON, text, correct } from './m3-helpers.js';
import { review } from './m4-helpers.js';
import { type Story, type Asked, CASE_URL, BANNER, EXPLAIN_S1, DRAFT_TEXT, EDITED, CHECK_C_R1, ADVICE, noDisclaimers, jarvisStory, askedStory, explain, decideNow, jvAct, count, auditAndOutbox, panelText, testIds, previewOf, caraR2 } from './m5-helpers.js';

const queueLine = (html: string) => { const at = html.indexOf('data-testid="jv-queue"'); return text(html.slice(at, html.indexOf('</p>', at))).replace(/^[^>]*>/, '').trim(); };

describe('audit and outbox of the five actions', () => {
  let t: TestApp; let s: Story; let snapshotId: string; let draftId: string;
  beforeAll(async () => { t = await createTestApp(); s = await jarvisStory(t); snapshotId = await review(t, s.ana); });
  afterAll(async () => { await t.close(); });

  it('`jarvis.explain.request`: one ok audit event by Ana, one outbox event `jarvis.explain.requested`, case version + 1 [contract 9.1 "one audit event and one outbox event"]', async () => {
    const v = await caseVersion(t);
    await expectOneOk(t, () => explain(t, s.ana, snapshotId), 'jarvis.explain.request', 'jarvis.explain.requested', 'ana');
    expect(await caseVersion(t)).toBe(v + 1);
    await t.jarvis.tick();
    draftId = (await t.sqlAdmin('select id from jarvis_drafts'))[0].id;
  });

  it('`jarvis.draft.approve` that requests the correction: two ok audit events (`jarvis.draft.approve`, and `correction.request` by Ana with reason code `engine.jarvis_draft`) and two outbox events (`jarvis.draft.approved` buyer only, `correction.requested` about C) [contract 9.1]', async () => {
    const before = await auditCounts(t); const v = await caseVersion(t);
    const r = await ok(decideNow(t, s.ana, 'approve', draftId, EDITED));
    const after = await auditCounts(t);
    expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 2, denied: 0, outbox: 2 });
    const audits = await t.sqlAdmin('select action, actor_user_id, result, reason_code from audit_events order by id desc limit 2');
    expect(audits.map((a: any) => a.action).sort()).toEqual(['correction.request', 'jarvis.draft.approve']);
    for (const a of audits) expect([a.actor_user_id, a.result]).toEqual([t.personas.ana.userId, 'ok']);
    expect(audits.find((a: any) => a.action === 'correction.request').reason_code).toBe('engine.jarvis_draft');
    const out = await t.sqlAdmin('select type, buyer_only, supplier_org_id from outbox_events order by seq desc limit 2');
    expect(out.find((o: any) => o.type === 'jarvis.draft.approved')).toMatchObject({ buyer_only: true });
    expect(out.find((o: any) => o.type === 'correction.requested')).toMatchObject({ supplier_org_id: t.personas.cara.orgId });
    expect(r.caseVersion).toBeGreaterThan(v);
  });

  it('`jarvis.pause` and `jarvis.resume`: one ok audit event by Priya and one outbox event each [contract 9.1]', async () => {
    const priya = await t.as('priya');
    await expectOneOk(t, () => jvAct(priya, 'jarvis.pause'), 'jarvis.pause', 'jarvis.paused', 'priya');
    await expectOneOk(t, () => jvAct(priya, 'jarvis.resume'), 'jarvis.resume', 'jarvis.resumed', 'priya');
  });

  it('Cara answers the correction with r2: one audit and one outbox event (`quote.revise` / `quote.revised`), and no pending draft is left [contract 7.1; 9.2]', async () => {
    const before = await auditCounts(t);
    await caraR2(s.cara);
    const after = await auditCounts(t);
    expect({ ok: after.ok - before.ok, outbox: after.outbox - before.outbox }).toEqual({ ok: 1, outbox: 1 });
    expect(await count(t, 'jarvis_drafts', "status = 'pending'")).toBe(0);
  });

  it('no task line, draft text, edited text or preview text is in any audit event or outbox payload [contract 9.1 "Draft and task texts never appear"; 9.4 "kind and counts only"]', async () => {
    const txt = await auditAndOutbox(t);
    for (const m of [...EXPLAIN_S1.map((l) => l.text), DRAFT_TEXT, EDITED, 'SYN-EDIT', CHECK_C_R1, 'Please state freight', 'goods total', 'Correction requested on your quote']) expect(txt, m).not.toContain(m);
  });

  it('every created task has exactly one `jarvis.task.proposed` audit event with no actor [contract 9.4]', async () => {
    await t.jarvis.tick();
    const tasks = await count(t, 'jarvis_tasks');
    expect(await count(t, 'audit_events', "action = 'jarvis.task.proposed' and actor_user_id is null and result = 'ok'")).toBe(tasks);
    expect((await t.sqlAdmin("select target_id, count(*)::int as n from audit_events where action = 'jarvis.task.proposed' group by 1 having count(*) > 1"))).toEqual([]);
  });
});

describe('reject: audit and outbox', () => {
  it('`jarvis.draft.reject`: one ok audit event by Ana, one outbox event `jarvis.draft.rejected` marked buyer only, case version + 1, no text [contract 9.1]', async () => {
    const t = await createTestApp();
    try {
      const s = await askedStory(t);
      const v = await caseVersion(t);
      await expectOneOk(t, () => decideNow(t, s.ana, 'reject', s.draftId), 'jarvis.draft.reject', 'jarvis.draft.rejected', 'ana');
      expect(await caseVersion(t)).toBe(v + 1);
      expect((await t.sqlAdmin('select buyer_only from outbox_events order by seq desc limit 1'))[0].buyer_only).toBe(true);
      expect(await auditAndOutbox(t)).not.toContain(DRAFT_TEXT);
    } finally { await t.close(); }
  });
});

describe('the desk queue and the pages in the sample story', () => {
  let t: TestApp; let s: Story;
  beforeAll(async () => { t = await createTestApp(); s = await jarvisStory(t); });
  afterAll(async () => { await t.close(); });

  it('Ana\'s desk reads "1 for you (1 revision comparison) · JARVIS: online"; the deadline watch is not counted [job file Task 2; contract 9.3 queue, 9.5 `jv-queue`]', async () => {
    expect(queueLine((await s.ana.get('/desk')).body)).toBe('1 for you (1 revision comparison) · JARVIS: online');
    expect((await s.ana.get('/api/jarvis/queue')).json()).toEqual({ jarvis: 'online', total: 1, parts: '1 revision comparison', previews: [] });
  });
  it('Cara\'s desk reads "1 for you (1 completeness check) · JARVIS: online" [contract 9.3 queue]', async () => {
    expect(queueLine((await s.cara.get('/desk')).body)).toBe('1 for you (1 completeness check) · JARVIS: online');
    expect((await s.cara.get('/api/jarvis/queue')).json()).toMatchObject({ total: 1, parts: '1 completeness check' });
  });
  it('Ben\'s queue counts only the check of his current r2, not the out-of-date one of r1 [contract 9.3 "the reader\'s current tasks"]', async () => {
    expect((await s.ben.get('/api/jarvis/queue')).json()).toMatchObject({ total: 1, parts: '1 completeness check' });
  });
  it('the buyer\'s panel: `jv-banner` with the fixed text, `jv-state` online, `jv-ask-blocked`, and "Revision comparison · B r1 → r2" with its citation [job file Task 2; contract 9.5]', async () => {
    const html = (await s.ana.get(CASE_URL)).body;
    expect([testIds(html, 'jv-banner'), testIds(html, 'jv-state'), testIds(html, 'jv-ask-blocked')]).toEqual([1, 1, 1]);
    const tx = panelText(html);
    expect(tx).toContain(BANNER);
    expect(tx).toContain('To ask JARVIS for an explanation, mark the comparison as reviewed first');
    expect(tx).toContain('Revision comparison · B r1 → r2');
    expect(tx).toContain('B r1→r2');
    expect(html).toMatch(/data-testid="jv-state">online</);
    expect(html.match(/data-testid="jv-task"[^>]*data-kind="[a-z_]+"/g)?.map((m) => /data-kind="([a-z_]+)"/.exec(m)![1]).sort()).toEqual(['deadline_watch', 'revision_comparison']);
  });
  it('the supplier\'s panel: the banner and "JARVIS · your completeness check" with Cara\'s r1 check (3 gaps) [job file Task 5; contract 9.5]', async () => {
    const html = (await s.cara.get(CASE_URL)).body;
    const tx = panelText(html);
    expect(tx).toContain(BANNER);
    expect(tx).toContain('JARVIS · your completeness check');
    expect(tx).toContain(CHECK_C_R1);
    expect(testIds(html, 'jv-task')).toBe(1);
  });
  it('a correction by hand (`correction.request`) writes exactly one notification preview, for the submitter Cara, with the reason [contract 9 "by hand or through a draft"; 9.3]', async () => {
    await ok(correct(t, s.ana, s.c1.revisionId));
    expect(await t.sqlAdmin('select user_id, org_id, case_id, body from notification_previews')).toEqual([{ user_id: t.personas.cara.userId, org_id: t.personas.cara.orgId, case_id: CASE_1, body: previewOf(REASON) }]);
    expect(text((await s.cara.get('/desk')).body)).toContain(previewOf(REASON));
  });
  it('a second correction by hand, on B r2, writes one preview for Ben; Ben and Cara each read their own only [contract 9.3 "the reader\'s own notification previews"]', async () => {
    await ok(correct(t, s.ana, s.b2.revisionId, 'SYN-REASON-B please confirm the delivery window'));
    expect(await count(t, 'notification_previews')).toBe(2);
    expect((await s.ben.get('/api/jarvis/queue')).json().previews.map((p: any) => p.body)).toEqual([previewOf('SYN-REASON-B please confirm the delivery window')]);
    expect((await s.cara.get('/api/jarvis/queue')).json().previews.map((p: any) => p.body)).toEqual([previewOf(REASON)]);
    expect((await s.ana.get('/api/jarvis/queue')).json().previews).toEqual([]);
  });
  it('a refused correction by hand writes no preview [contract 7.1 "Returned for correction"]', async () => {
    expect((await correct(t, s.ana, s.c1.revisionId)).status).toBe(409);
    expect(await count(t, 'notification_previews')).toBe(2);
  });
});

describe('the pages after the answer', () => {
  let t: TestApp; let s: Asked;
  beforeAll(async () => { t = await createTestApp(); s = await askedStory(t); });
  afterAll(async () => { await t.close(); });

  it('Ana\'s desk reads "3 for you (1 explanation, 1 revision comparison, 1 correction draft) · JARVIS: online" [contract 9.3 queue "current tasks plus pending drafts"; 9.5]', async () => {
    expect(queueLine((await s.ana.get('/desk')).body)).toBe('3 for you (1 explanation, 1 revision comparison, 1 correction draft) · JARVIS: online');
  });
  it('the panel shows the six lines with their citations and the draft "from JARVIS 02, to Cara (C)" with a text field and both buttons [job file Task 3, 4; contract 9.5]', async () => {
    const html = (await s.ana.get(CASE_URL)).body;
    const tx = panelText(html);
    for (const l of EXPLAIN_S1) expect(tx, l.text).toContain(l.text);
    expect(tx).toContain('from JARVIS 02, to Cara (C)');
    expect(tx).toContain(DRAFT_TEXT);
    expect(html).toMatch(/<textarea[^>]*name="body"[^>]*>Please state freight, insurance and tax status for RFQ-0001\. Your revision 1 is kept unchanged\.<\/textarea>/);
    expect(html.match(/data-kind="[a-z_]+"/g)).toEqual(['data-kind="comparison_explanation"', 'data-kind="revision_comparison"', 'data-kind="deadline_watch"']);
    expect(html).toContain('data-testid="jv-draft" data-status="pending"');
  });
  for (const who of ['ana', 'cara', 'ben'] as const) {
    it(`${who}'s case page and desk hold no ranking or advice word outside the fixed disclaimers [contract 9.2 last paragraph; BLUEPRINT ch. 6; design review 3.4 "No ranking"]`, async () => {
      for (const url of [CASE_URL, '/desk']) {
        const tx = noDisclaimers(text((await s[who].get(url)).body));
        expect(tx.match(ADVICE)?.[0] ?? null, url).toBeNull();
      }
    });
  }
  it('the JARVIS panel itself holds no ranking or advice word at all apart from "not advice" [design review 3.4 banner]', async () => {
    const tx = panelText((await s.ana.get(CASE_URL)).body).replace(/not advice/g, ' ');
    expect(tx.match(ADVICE)?.[0] ?? null).toBeNull();
    expect(tx).not.toMatch(/\badvice\b|\badvise\b/i);
  });
  it('the approve form route with an edited text: 303, the correction carries the edited text, and the ribbon reads Correction requested · Cara (C) · Submit revised quote [job file Task 4; contract 9.5 form routes]', async () => {
    const r = await s.ana.postForm(`${CASE_URL}/jarvis/drafts/${s.draftId}/approve`, { expectedVersion: String(await caseVersion(t)), body: EDITED });
    expect(r.status).toBe(303);
    expect((await t.sqlAdmin('select reason from correction_requests'))[0].reason).toBe(EDITED);
    const html = (await s.ana.get(CASE_URL)).body;
    const at = html.indexOf('data-testid="ribbon"');
    const ribbon = text(html.slice(at, at + 1500));
    for (const part of ['Correction requested', 'Cara (C)', 'Submit revised quote']) expect(ribbon).toContain(part);
    expect(html).toContain('data-testid="jv-draft" data-status="approved"');
  });
  it('the approve form route with a stale version is refused: nothing more is saved [contract 9.5 "303 back with the refusal"]', async () => {
    const r = await s.ana.postForm(`${CASE_URL}/jarvis/drafts/${s.draftId}/approve`, { expectedVersion: '1', body: 'SYN second try' });
    expect(r.status).toBe(303);
    expect(await count(t, 'correction_requests')).toBe(1);
    expect((await t.sqlAdmin('select final_body from jarvis_drafts'))[0].final_body).toBe(EDITED);
  });
});
