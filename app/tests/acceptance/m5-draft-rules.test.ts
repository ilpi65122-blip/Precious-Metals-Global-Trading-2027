// Draft rules: a named reviewer approves (with the draft's text or an edited one) or rejects, once; the approval requests
// the correction through the normal rule; a draft whose revision changed is superseded and cannot be approved (design
// review 3.4 "Approving creates the correction request through the engine (one transaction) and one local notification
// preview"; 4.1 row "JARVIS: approve a draft: named reviewer only"; 4.2 "JARVIS task / draft"; BLUEPRINT ch. 7 "drafts
// only"; m5 job file Task 4; contract 9.1 checks and results, 9.2 "A decided draft is final", 7.1 refusal texts).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { expectError } from './helpers.js';
import { CASE_1, B_R1, ok, supplierAct, moveClockTo, caseVersion } from './m2-helpers.js';
import { correct, buyerCase, expectMessage } from './m3-helpers.js';
import { type Asked, DEAD_ID, DRAFT_TEXT, EDITED, askedStory, panel, tasksOf, decide, decideNow, count, previewOf, expectNoWrite, C_FULL } from './m5-helpers.js';

const shownDraft = async (s: Asked) => tasksOf(await panel(s.ana), 'comparison_explanation')[0].drafts[0];
const draftRow = async (t: TestApp, id: string) => (await t.sqlAdmin('select status, body, final_body, correction_id, decided_by, decided_at from jarvis_drafts where id = $1', [id]))[0];

for (const [label, body, final] of [['the draft\'s own text (body left out)', undefined, DRAFT_TEXT], ['an edited text', EDITED, EDITED]] as const) {
  describe(`approve with ${label}`, () => {
    let t: TestApp; let s: Asked; let res: any;
    beforeAll(async () => { t = await createTestApp(); s = await askedStory(t); res = await ok(decideNow(t, s.ana, 'approve', s.draftId, body)); });
    afterAll(async () => { await t.close(); });

    it('the answer is the result of `correction.request` plus `{ draftId, draftStatus: "approved" }` [contract 9.1 results]', async () => {
      expect(res.result).toMatchObject({ caseId: CASE_1, status: 'Correction requested', quoteId: s.c1.quoteId, revisionId: s.c1.revisionId, quoteStatus: 'correction_requested', draftId: s.draftId, draftStatus: 'approved' });
      expect(res.result.correctionId).toMatch(/^[0-9a-f-]{36}$/);
    });
    it('one correction request on C r1 whose reason is the final text; the ribbon reads Correction requested · Cara (C) · Submit revised quote [contract 9.1 "with that text as the reason"; job file Task 4]', async () => {
      expect(await t.sqlAdmin('select revision_id, reason, requested_by from correction_requests')).toEqual([{ revision_id: s.c1.revisionId, reason: final, requested_by: t.personas.ana.userId }]);
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Correction requested', responsible: 'Cara (C)', nextAction: 'Submit revised quote' });
    });
    it('the draft is `approved` with the final text, the JARVIS text kept, the correction id and the decision by Ana [data model `jarvis_drafts` "approved ⇔ a correction id"]', async () => {
      const d = await draftRow(t, s.draftId);
      expect([d.status, d.body, d.final_body, d.correction_id, d.decided_by]).toEqual(['approved', DRAFT_TEXT, final, res.result.correctionId, t.personas.ana.userId]);
      expect(await shownDraft(s)).toMatchObject({ status: 'approved', body: DRAFT_TEXT, finalBody: final });
      expect((await shownDraft(s)).decidedAt).toBe('D1 11:30');
    });
    it('Cara sees the final text as the reason on her returned r1, which is kept unchanged [contract 9.1; 7.3 `correction`]', async () => {
      const q = (await s.cara.get(`/api/cases/${CASE_1}/quotes`)).json().quotes[0];
      expect(q.revisions[0].correction.reason).toBe(final);
      expect(q.revisions[0]).toMatchObject({ revisionNo: 1, unitPrice: '49.70', freight: null });
      expect((await s.cara.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Correction requested', nextAction: 'Submit revised quote' });
    });
    it('Cara has exactly one notification preview with that text [contract 9 "one notification preview"; 9.3]', async () => {
      expect((await s.cara.get('/api/jarvis/queue')).json().previews.map((p: any) => p.body)).toEqual([previewOf(final)]);
      expect(await count(t, 'notification_previews')).toBe(1);
    });
    it('approving again → 409 "This draft is already approved"; no second correction or preview [contract 9.1 "not pending → 409"]', async () => {
      await expectNoWrite(t, async () => expectMessage(await decideNow(t, s.ana, 'approve', s.draftId, EDITED), 409, 'This draft is already approved'));
    });
    it('rejecting an approved draft → 409 "This draft is already approved" [contract 9.1; 9.2 "A decided draft is final"]', async () => {
      await expectNoWrite(t, async () => expectMessage(await decideNow(t, s.ana, 'reject', s.draftId), 409, 'This draft is already approved'));
    });
    it('Cara answers with r2: the case is "Revised quote under review" and the approved draft stays approved [job file Task 5]', async () => {
      await ok(supplierAct(s.cara, 'quote.revise', C_FULL));
      expect((await buyerCase(s.ana)).case.status).toBe('Revised quote under review');
      expect((await shownDraft(s)).status).toBe('approved');
    });
  });
}

describe('reject, and the input checks', () => {
  let t: TestApp; let s: Asked;
  beforeAll(async () => { t = await createTestApp(); s = await askedStory(t); });
  afterAll(async () => { await t.close(); });

  const BAD: Array<[string, () => Promise<any>, number]> = [
    ['approve with a body of 0 characters → 422', () => decideNow(t, s.ana, 'approve', s.draftId, ''), 422],
    ['approve with a body of 501 characters → 422', () => decideNow(t, s.ana, 'approve', s.draftId, 'x'.repeat(501)), 422],
    ['approve with a body that is not a text → 422', () => decideNow(t, s.ana, 'approve', s.draftId, 42), 422],
    ['approve without `draftId` → 422', () => decideNow(t, s.ana, 'approve', undefined), 422],
    ['reject without `draftId` → 422', () => decideNow(t, s.ana, 'reject', undefined), 422],
    ['approve an unknown draft id → 404', () => decideNow(t, s.ana, 'approve', DEAD_ID), 404],
    ['reject an unknown draft id → 404', () => decideNow(t, s.ana, 'reject', DEAD_ID), 404],
    ['approve with a stale case version → 409 `stale_version`', async () => decide(t, s.ana, 'approve', s.draftId, undefined, { expectedVersion: (await caseVersion(t)) - 1 }), 409],
    ['reject with a stale case version → 409 `stale_version`', async () => decide(t, s.ana, 'reject', s.draftId, undefined, { expectedVersion: (await caseVersion(t)) - 1 }), 409],
    ['approve without `expectedVersion` → 422', () => decide(t, s.ana, 'approve', s.draftId), 422],
  ];
  for (const [name, send, status] of BAD) {
    it(`${name}; the draft stays pending, nothing written [contract 9.1 checks]`, async () => {
      await expectNoWrite(t, async () => {
        const r = await send();
        expect(r.status, r.body).toBe(status);
        if (name.includes('stale')) expect(r.json().error.code).toBe('stale_version');
        if (status === 404) expectError(r, 404);
      });
      expect((await draftRow(t, s.draftId)).status).toBe('pending');
    });
  }

  for (const [p, status] of [['ben', 403], ['cara', 403], ['bo', 404], ['bea', 404], ['dev', 404], ['priya', 404], ['rui', 404]] as const) {
    for (const what of ['approve', 'reject'] as const) {
      it(`${p} is not the reviewer: jarvis.draft.${what} → ${status}, the draft stays pending [contract 9.1 "the draft's named reviewer"; design review 4.1 "named reviewer only"]`, async () => {
        const c = await t.as(p);
        await expectNoWrite(t, async () => { const r = await decideNow(t, c, what, s.draftId, what === 'approve' ? EDITED : undefined); expect(r.status, r.body).toBe(status); expect(r.body).not.toContain(DRAFT_TEXT); });
        expect((await draftRow(t, s.draftId)).status).toBe('pending');
      });
    }
  }

  it('an idempotency key on reject: the same key and payload give the stored answer once; no second audit event [contract 2.3]', async () => {
    const v = await caseVersion(t);
    const a = await ok(decide(t, s.ana, 'reject', s.draftId, undefined, { expectedVersion: v, idempotencyKey: 'syn-reject-1' }));
    const audits = await count(t, 'audit_events');
    const b = await ok(decide(t, s.ana, 'reject', s.draftId, undefined, { expectedVersion: v, idempotencyKey: 'syn-reject-1' }));
    expect(b).toEqual(a);
    expect(await count(t, 'audit_events')).toBe(audits);
  });
  it('the rejected draft: `{ caseId, status, draftId, draftStatus: "rejected" }`, no correction, no preview, the quote still under review [contract 9.1 results]', async () => {
    const d = await draftRow(t, s.draftId);
    expect([d.status, d.final_body, d.correction_id, d.decided_by]).toEqual(['rejected', null, null, t.personas.ana.userId]);
    expect(await shownDraft(s)).toMatchObject({ status: 'rejected', finalBody: null });
    expect(await count(t, 'correction_requests')).toBe(0);
    expect(await count(t, 'notification_previews')).toBe(0);
    expect((await buyerCase(s.ana)).case.status).toBe('Quotes under review');
  });
  it('rejecting again → 409 "This draft is already rejected" [contract 9.1]', async () => {
    await expectNoWrite(t, async () => expectMessage(await decideNow(t, s.ana, 'reject', s.draftId), 409, 'This draft is already rejected'));
  });
  it('approving a rejected draft → 409 "This draft is already rejected"; no correction [contract 9.1; 9.2 final]', async () => {
    await expectNoWrite(t, async () => expectMessage(await decideNow(t, s.ana, 'approve', s.draftId, EDITED), 409, 'This draft is already rejected'));
  });
  it('after a rejection the correction by hand still works [design review 3.4; contract 7.1]', async () => {
    expect((await ok(correct(t, s.ana, s.c1.revisionId))).result.quoteStatus).toBe('correction_requested');
  });
});

describe('approve at the limit', () => {
  it('a body of exactly 500 characters is accepted and becomes the reason [contract 9.1 "body 1–500"]', async () => {
    const t = await createTestApp();
    try {
      const s = await askedStory(t);
      const body = 'y'.repeat(500);
      expect((await ok(decideNow(t, s.ana, 'approve', s.draftId, body))).result.draftStatus).toBe('approved');
      expect((await t.sqlAdmin('select reason from correction_requests'))[0].reason).toBe(body);
    } finally { await t.close(); }
  });
});

const SUPERSEDED: Array<[string, (t: TestApp, s: Asked) => Promise<unknown>, string]> = [
  ['C revises (free revision r2)', (_t, s) => ok(supplierAct(s.cara, 'quote.revise', C_FULL)), 'Replaced by r2'],
  ['a correction by hand on C r1', (t, s) => ok(correct(t, s.ana, s.c1.revisionId)), 'Returned for correction'],
  ['Cara withdraws', (_t, s) => ok(supplierAct(s.cara, 'quote.withdraw', {})), 'Withdrawn by the supplier'],
];
for (const [name, change, message] of SUPERSEDED) {
  describe(`superseded draft: after ${name}`, () => {
    let t: TestApp; let s: Asked;
    beforeAll(async () => { t = await createTestApp(); s = await askedStory(t); await change(t, s); });
    afterAll(async () => { await t.close(); });

    it('the draft is shown `superseded` and stored `pending` [contract 9.2 "shown as superseded while pending"]', async () => {
      expect((await shownDraft(s)).status).toBe('superseded');
      expect((await draftRow(t, s.draftId)).status).toBe('pending');
    });
    it(`approval is refused with the m3 text: 409 "${message}"; nothing written, the draft stays pending [contract 9.1 "the checks and texts of correction.request (7.1)"]`, async () => {
      await expectNoWrite(t, async () => expectMessage(await decideNow(t, s.ana, 'approve', s.draftId, EDITED), 409, message));
      expect((await draftRow(t, s.draftId)).status).toBe('pending');
    });
    it('the buyer\'s page shows the draft as superseded with no approve form [contract 9.5 `jv-draft` `data-status`]', async () => {
      const html = (await s.ana.get(`/cases/${CASE_1}`)).body;
      expect(html).toContain('data-testid="jv-draft" data-status="superseded"');
      expect(html).not.toContain(`/jarvis/drafts/${s.draftId}/approve`);
    });
  });
}

describe('superseded draft: other ways', () => {
  it('after C r1 expires (D2 12:00) approval is refused with "Quote expired" [contract 9.1, 7.1]', async () => {
    const t = await createTestApp();
    try {
      const s = await askedStory(t);
      await moveClockTo(t, 'D2 12:00');
      expect((await shownDraft(s)).status).toBe('superseded');
      expectMessage(await decideNow(t, s.ana, 'approve', s.draftId), 409, 'Quote expired');
      expect((await draftRow(t, s.draftId)).status).toBe('pending');
    } finally { await t.close(); }
  });
  it('a change to another supplier\'s quote (B r3) does not supersede the draft to Cara: it can still be approved [contract 9.2 "its revision is no longer current"]', async () => {
    const t = await createTestApp();
    try {
      const s = await askedStory(t);
      await ok(supplierAct(s.ben, 'quote.revise', { ...B_R1, unitPrice: '49.75', freight: '120.00' }));
      expect((await shownDraft(s)).status).toBe('pending');
      expect((await ok(decideNow(t, s.ana, 'approve', s.draftId))).result.draftStatus).toBe('approved');
    } finally { await t.close(); }
  });
});
