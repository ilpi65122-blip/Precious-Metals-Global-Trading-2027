// T13, the m5 rows: each of the five actions has an "allowed" test for the right persona and a "denied" test for every
// other persona and for signed out; the buttons match can{} (`askJarvis`, `decideDraft`, `pauseJarvis`) (design review
// part 5 T13; 3.1 "one transition table drives four things"; 4.1 rows "JARVIS: explanation, revision comparison",
// "JARVIS: approve a draft", "Pause/resume JARVIS"; m5 job file Output T13; contract 2.2, 9.1, 9.5).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client, type Res } from '../../src/testing.js';
import { expectError } from './helpers.js';
import { CASE_1, B_R1, ok, supplierAct, caseVersion, auditCounts, expectOneOk } from './m2-helpers.js';
import { review } from './m4-helpers.js';
import { type Story, ALL_PERSONAS, type Persona, CASE_URL, EDITED, jarvisStory, reviewAndAsk, explain, decideNow, jvAct, pause, count, m5Snapshot, panel, tasksOf, testIds, jvForms } from './m5-helpers.js';

interface Ctx { t: TestApp; s: Story; snapshotId: string; draftId: string }
interface Spec {
  action: string; outboxType: string; allowed: Persona; denied: (p: Persona) => 403 | 404;
  send: (x: Ctx, c: Client) => Promise<Res>;
  after: (x: Ctx, r: Res) => Promise<void>;
}
const supplier403 = (p: Persona) => (p === 'ben' || p === 'cara' ? 403 : 404);
const draftStatus = async (x: Ctx) => (await x.t.sqlAdmin('select status from jarvis_drafts where id = $1', [x.draftId]))[0].status;

const TABLE: Spec[] = [
  { action: 'jarvis.explain.request', outboxType: 'jarvis.explain.requested', allowed: 'ana', denied: supplier403,
    send: (x, c) => explain(x.t, c, x.snapshotId),
    after: async (x, r) => { expect(r.json().result).toMatchObject({ snapshotId: x.snapshotId, label: 'S-1' }); expect(await count(x.t, 'jarvis_requests')).toBe(1); } },
  { action: 'jarvis.draft.reject', outboxType: 'jarvis.draft.rejected', allowed: 'ana', denied: supplier403,
    send: (x, c) => decideNow(x.t, c, 'reject', x.draftId),
    after: async (x, r) => { expect(r.json().result).toMatchObject({ draftId: x.draftId, draftStatus: 'rejected' }); expect(await draftStatus(x)).toBe('rejected'); } },
  { action: 'jarvis.draft.approve', outboxType: 'correction.requested', allowed: 'ana', denied: supplier403,
    send: (x, c) => decideNow(x.t, c, 'approve', x.draftId, EDITED),
    after: async (x, r) => { expect(r.json().result).toMatchObject({ draftId: x.draftId, draftStatus: 'approved' }); expect(await draftStatus(x)).toBe('approved'); } },
  { action: 'jarvis.pause', outboxType: 'jarvis.paused', allowed: 'priya', denied: () => 403,
    send: (_x, c) => jvAct(c, 'jarvis.pause'),
    after: async (x, r) => { expect(r.json().result).toEqual({ paused: true }); expect((await x.t.sqlAdmin('select paused from jarvis_state'))[0].paused).toBe(true); } },
  { action: 'jarvis.resume', outboxType: 'jarvis.resumed', allowed: 'priya', denied: () => 403,
    send: (_x, c) => jvAct(c, 'jarvis.resume'),
    after: async (x, r) => { expect(r.json().result).toEqual({ paused: false }); expect((await x.t.sqlAdmin('select paused from jarvis_state'))[0].paused).toBe(false); } },
];

async function setup(spec: Spec): Promise<Ctx> {
  const t = await createTestApp();
  const s = await jarvisStory(t);
  let snapshotId = ''; let draftId = '';
  if (spec.action === 'jarvis.explain.request') snapshotId = await review(t, s.ana);
  if (spec.action.startsWith('jarvis.draft')) {
    snapshotId = await reviewAndAsk(t, s.ana); await t.jarvis.tick();
    draftId = tasksOf(await panel(s.ana), 'comparison_explanation')[0].drafts[0].id;
  }
  if (spec.action === 'jarvis.resume') await pause(t);
  return { t, s, snapshotId, draftId };
}

describe('T13 m5 transition table: generated allowed and denied tests', () => {
  for (const spec of TABLE) {
    describe(spec.action, () => {
      let x: Ctx;
      beforeAll(async () => { x = await setup(spec); });
      afterAll(async () => { await x.t.close(); });

      for (const p of ALL_PERSONAS.filter((q) => q !== spec.allowed)) {
        const status = spec.denied(p);
        it(`DENIED: ${p} may not ${spec.action} → ${status}, one denied audit event, no outbox, nothing changed [contract 9.1 "Who may"; 2.2]`, async () => {
          const c = await x.t.as(p);
          const stateBefore = await m5Snapshot(x.t);
          const before = await auditCounts(x.t);
          const r = await spec.send(x, c);
          expectError(r, status, status === 404 ? 'not_found' : 'forbidden');
          const after = await auditCounts(x.t);
          expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 0, denied: 1, outbox: 0 });
          expect({ ...(await m5Snapshot(x.t)), audit_events: 0 }).toEqual({ ...stateBefore, audit_events: 0 });
        });
      }

      it(`DENIED: signed out may not ${spec.action} → 404, nothing changed [contract 2.2 "not signed in"]`, async () => {
        const stateBefore = await m5Snapshot(x.t);
        expectError(await spec.send(x, x.t.anonymous()), 404, 'not_found');
        expect({ ...(await m5Snapshot(x.t)), audit_events: 0 }).toEqual({ ...stateBefore, audit_events: 0 });
      });

      it(`ALLOWED: ${spec.allowed} may ${spec.action} → 200${spec.action === 'jarvis.draft.approve' ? ', two audit and two outbox events (the draft and the correction)' : ', one ok audit event, one outbox event'} [contract 9.1]`, async () => {
        const c = await x.t.as(spec.allowed);
        if (spec.action === 'jarvis.draft.approve') {
          const before = await auditCounts(x.t);
          const r = await spec.send(x, c);
          expect(r.status, r.body).toBe(200);
          const after = await auditCounts(x.t);
          expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 2, denied: 0, outbox: 2 });
          await spec.after(x, r);
        } else {
          const r = await expectOneOk(x.t, () => spec.send(x, c), spec.action, spec.outboxType, spec.allowed);
          await spec.after(x, r);
        }
      });
    });
  }
});

describe('T13 the buttons match can{}', () => {
  let t: TestApp; let s: Story; let priya: Client;
  const page = async (c: Client) => (await c.get(CASE_URL)).body;
  const can = async (c: Client) => (await c.get(`/api/cases/${CASE_1}`)).json().can;
  beforeAll(async () => { t = await createTestApp(); s = await jarvisStory(t); priya = await t.as('priya'); });
  afterAll(async () => { await t.close(); });

  it('before a review: the buyer\'s page has `jv-ask-blocked` and no ask form; `can.askJarvis` is true for the buyer [contract 9.5; job file Task 2]', async () => {
    const html = await page(s.ana);
    expect([testIds(html, 'jv-ask-blocked'), testIds(html, 'jv-ask'), testIds(html, 'jv-waiting')]).toEqual([1, 0, 0]);
    expect(html).not.toContain(`action="${CASE_URL}/jarvis/explain"`);
    expect(await can(s.ana)).toMatchObject({ askJarvis: true, decideDraft: true });
  });
  it('a supplier\'s `can{}` has no true `askJarvis` or `decideDraft`, and its page has no JARVIS form [T13; contract 9 "the buyer\'s can{} has two more flags"]', async () => {
    for (const c of [s.ben, s.cara]) {
      const k = await can(c);
      expect([k.askJarvis ?? false, k.decideDraft ?? false]).toEqual([false, false]);
      const html = await page(c);
      expect(jvForms(html)).toBe(0);
      expect(testIds(html, 'jv-ask') + testIds(html, 'jv-draft')).toBe(0);
    }
  });
  it('Bo\'s page of the case is 404 with no JARVIS form or text [T13; contract 2.2]', async () => {
    const r = await (await t.as('bo')).get(CASE_URL);
    expect(r.status).toBe(404);
    expect(jvForms(r.body)).toBe(0);
    expect(r.body).not.toContain('jv-banner');
  });
  it('with a current, not yet asked review: the page has the ask form with the button "Ask JARVIS to explain S-1 as Ardent Vale Bullion (A)" [contract 9.5 `jv-ask`]', async () => {
    const snapshotId = await review(t, s.ana);
    const html = await page(s.ana);
    expect([testIds(html, 'jv-ask-blocked'), testIds(html, 'jv-ask'), testIds(html, 'jv-waiting')]).toEqual([0, 1, 0]);
    expect(html).toContain(`action="${CASE_URL}/jarvis/explain"`);
    expect(html).toContain('Ask JARVIS to explain S-1 as Ardent Vale Bullion (A)');
    expect(html).toContain(`value="${snapshotId}"`);
  });
  it('a supplier posting the ask form route is refused and nothing is written [contract 9.5 form routes; 9.1]', async () => {
    const snap = (await t.sqlAdmin('select id from comparison_snapshots'))[0].id;
    for (const c of [s.ben, s.cara, await t.as('bo')]) await c.postForm(`${CASE_URL}/jarvis/explain`, { expectedVersion: String(await caseVersion(t)), snapshotId: snap });
    expect(await count(t, 'jarvis_requests')).toBe(0);
  });
  it('the ask form route works for Ana: 303 back to the case, one request; then the page has `jv-waiting` and no ask form [contract 9.5]', async () => {
    const snap = (await t.sqlAdmin('select id from comparison_snapshots'))[0].id;
    const r = await s.ana.postForm(`${CASE_URL}/jarvis/explain`, { expectedVersion: String(await caseVersion(t)), snapshotId: snap });
    expect(r.status).toBe(303);
    expect(String(r.headers.location)).toContain(CASE_URL);
    expect(await count(t, 'jarvis_requests')).toBe(1);
    const html = await page(s.ana);
    expect([testIds(html, 'jv-ask'), testIds(html, 'jv-waiting')]).toEqual([0, 1]);
    expect(html).not.toContain(`action="${CASE_URL}/jarvis/explain"`);
  });
  it('after the answer: one pending draft with a text field, "Approve and request correction as Ardent Vale Bullion (A)" and "Reject this draft"; no ask form [contract 9.5]', async () => {
    await t.jarvis.tick();
    const html = await page(s.ana);
    expect(html).toContain('data-testid="jv-draft" data-status="pending"');
    expect(html).toContain('Approve and request correction as Ardent Vale Bullion (A)');
    expect(html).toContain('Reject this draft');
    expect(html.split('/approve"').length - 1).toBe(1);
    expect(testIds(html, 'jv-ask')).toBe(0);
  });
  it('the supplier the draft is addressed to has no draft, no form and no ask on her page [T13; contract 9.2]', async () => {
    const html = await page(s.cara);
    expect(jvForms(html)).toBe(0);
    expect(testIds(html, 'jv-draft')).toBe(0);
  });
  it('the reject form route works for Ana: 303, the draft is rejected, and the page shows no decision form any more [contract 9.5]', async () => {
    const id = (await t.sqlAdmin('select id from jarvis_drafts'))[0].id;
    await s.cara.postForm(`${CASE_URL}/jarvis/drafts/${id}/reject`, { expectedVersion: String(await caseVersion(t)) });
    expect((await t.sqlAdmin('select status from jarvis_drafts'))[0].status).toBe('pending');
    const r = await s.ana.postForm(`${CASE_URL}/jarvis/drafts/${id}/reject`, { expectedVersion: String(await caseVersion(t)) });
    expect(r.status).toBe(303);
    expect((await t.sqlAdmin('select status from jarvis_drafts'))[0].status).toBe('rejected');
    const html = await page(s.ana);
    expect(html).toContain('data-testid="jv-draft" data-status="rejected"');
    expect(html).not.toContain('/approve"');
  });
  it('after a quote changes the review is stale: no ask form until the comparison is reviewed again [T13 "only with a current, not yet asked review"]', async () => {
    await ok(supplierAct(s.ben, 'quote.revise', { ...B_R1, unitPrice: '49.75', freight: '120.00' }));
    const html = await page(s.ana);
    expect(testIds(html, 'jv-ask')).toBe(0);
    expect(html).not.toContain(`action="${CASE_URL}/jarvis/explain"`);
    await review(t, s.ana);
    expect(await page(s.ana)).toContain('Ask JARVIS to explain S-2 as Ardent Vale Bullion (A)');
  });
  it('`can.pauseJarvis` is true for Priya only [contract 9 "`GlobalCan` has `pauseJarvis`"]', async () => {
    for (const p of ALL_PERSONAS) expect((await (await t.as(p)).get('/api/me')).json().can.pauseJarvis ?? false, p).toBe(p === 'priya');
  });
  it('the tower has the pause form for the operator ("Pause JARVIS", then "Resume JARVIS"); nobody else gets the tower [contract 9.5]', async () => {
    let html = (await priya.get('/tower')).body;
    expect(html).toContain('action="/tower/jarvis"');
    expect(html).toContain('Pause JARVIS');
    expect(html).not.toContain('Resume JARVIS');
    const r = await priya.postForm('/tower/jarvis', { do: 'pause' });
    expect(r.status).toBe(303);
    expect((await t.sqlAdmin('select paused from jarvis_state'))[0].paused).toBe(true);
    html = (await priya.get('/tower')).body;
    expect(html).toContain('Resume JARVIS');
    expect(html).not.toContain('Pause JARVIS');
    for (const p of ['ana', 'ben', 'bo', 'rui'] as const) expect((await (await t.as(p)).get('/tower')).body, p).not.toContain('action="/tower/jarvis"');
  });
  it('the tower form route is refused for everyone but the operator: still paused after their "resume" [contract 9.5; 9.1]', async () => {
    for (const p of ['ana', 'ben', 'bea', 'rui'] as const) await (await t.as(p)).postForm('/tower/jarvis', { do: 'resume' });
    await t.anonymous().postForm('/tower/jarvis', { do: 'resume' });
    expect((await t.sqlAdmin('select paused from jarvis_state'))[0].paused).toBe(true);
    expect((await priya.postForm('/tower/jarvis', { do: 'resume' })).status).toBe(303);
    expect((await t.sqlAdmin('select paused from jarvis_state'))[0].paused).toBe(false);
  });
});
