// The `room.open` parts of T18, T24 and T2, and the other gates of the "Open discussion" transaction (design review part
// 5.1 T2 "after D2 12:00 C r1 is not selectable", T18 "B revises after Ana loaded the snapshot → room.open 409", T24
// "selecting a superseded, returned or withdrawn revision → 409 with its blocked reason"; 3.3 G-Eligibility, G-Window,
// G-Validity, G-Current, G-Freshness and their texts; 4.3 transaction step 3; m4 job file Output "Gates with exact texts";
// contract 8.1 "Checks of room.open" 2 to 5). Each refusal writes nothing and one denied audit event.
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { ORG, act, ok, playStory, supplierAct, buyerAct, moveClockTo, expectOneDenied } from './m2-helpers.js';
import { REASON, B_R3, comparison, col, correct, longStory, count, buyerCase } from './m3-helpers.js';
import { type Story, DEAD_ID, review, gapIds, sendOpen, expectNoWrite } from './m4-helpers.js';

async function withStory(fn: (t: TestApp, s: Story) => Promise<void>) {
  const t = await createTestApp();
  try { await fn(t, await playStory(t)); } finally { await t.close(); }
}
/** The refusal, with: nothing written, one denied audit event, no outbox event, no room. */
async function refused(t: TestApp, s: Story, payload: Record<string, unknown>, status: number, message?: string, code?: string) {
  await expectNoWrite(t, () => expectOneDenied(t, () => sendOpen(t, s.ana, payload), status, message, code));
  expect(await count(t, 'rooms')).toBe(0);
  expect(await count(t, 'quotes', "status in ('selected', 'not_selected')")).toBe(0);
}

describe('T18 stale snapshot on `room.open` (G-Freshness)', () => {
  it('Ben revises after the review → opening C r1 on S-1 is 409 "A quote changed since you reviewed it"; no room [T18; 3.3 G-Freshness; contract 8.1 check 5]', async () => {
    await withStory(async (t, s) => {
      const s1 = await review(t, s.ana);
      const gaps = await gapIds(s.ana, 'C');
      await ok(supplierAct(s.ben, 'quote.revise', B_R3));
      await refused(t, s, { revisionId: s.c1.revisionId, snapshotId: s1, acknowledgedGaps: gaps }, 409, 'A quote changed since you reviewed it', 'invalid_state');
    });
  });

  it('opening the new B r3 itself on the old S-1 is refused the same way; after a new review (S-2) it opens [T18; contract 7.3 `reviewed.current`]', async () => {
    await withStory(async (t, s) => {
      const s1 = await review(t, s.ana);
      const b3 = (await ok(supplierAct(s.ben, 'quote.revise', B_R3))).result;
      await refused(t, s, { revisionId: b3.revisionId, snapshotId: s1, acknowledgedGaps: [] }, 409, 'A quote changed since you reviewed it', 'invalid_state');
      const s2 = await review(t, s.ana);
      expect(s2).not.toBe(s1);
      const r = await sendOpen(t, s.ana, { revisionId: b3.revisionId, snapshotId: s2, acknowledgedGaps: [] });
      expect(r.status, r.body).toBe(200);
      expect(r.json().result).toMatchObject({ revisionId: b3.revisionId, snapshotId: s2 });
    });
  });

  it('Cara withdraws after the review → opening B r2 on S-1 is 409 "A quote changed since you reviewed it" [T18; contract 7.1 "live revision set"]', async () => {
    await withStory(async (t, s) => {
      const s1 = await review(t, s.ana);
      await ok(supplierAct(s.cara, 'quote.withdraw', {}));
      await refused(t, s, { revisionId: s.b2.revisionId, snapshotId: s1, acknowledgedGaps: [] }, 409, 'A quote changed since you reviewed it', 'invalid_state');
    });
  });

  it('no snapshot id → 422 "snapshotId is required: mark the comparison as reviewed first"; no review at all gives the same [T18; job file "only from a current review"; contract 8.1 check 2]', async () => {
    await withStory(async (t, s) => {
      const gaps = await gapIds(s.ana, 'C');
      await refused(t, s, { revisionId: s.c1.revisionId, acknowledgedGaps: gaps }, 422, 'snapshotId is required: mark the comparison as reviewed first', 'invalid_input');
      await review(t, s.ana);
      await refused(t, s, { revisionId: s.c1.revisionId, acknowledgedGaps: gaps }, 422, 'snapshotId is required: mark the comparison as reviewed first', 'invalid_input');
    });
  });

  it('a snapshot id that is not on this case → 404; a revision id that is not on this case → 404; no revision id → 422 [contract 8.1 checks 2, 3, 5]', async () => {
    await withStory(async (t, s) => {
      const s1 = await review(t, s.ana);
      const gaps = await gapIds(s.ana, 'C');
      await refused(t, s, { revisionId: s.c1.revisionId, snapshotId: DEAD_ID, acknowledgedGaps: gaps }, 404);
      await refused(t, s, { revisionId: DEAD_ID, snapshotId: s1, acknowledgedGaps: [] }, 404);
      await refused(t, s, { snapshotId: s1, acknowledgedGaps: [] }, 422, undefined, 'invalid_input');
    });
  });
});

describe('T24 blocked reasons on `room.open` (G-Current)', () => {
  it('superseded: B r1 → 409 "Replaced by r2" [T24; contract 8.1 check 4]', async () => {
    await withStory(async (t, s) => {
      const s1 = await review(t, s.ana);
      await refused(t, s, { revisionId: s.b1.revisionId, snapshotId: s1, acknowledgedGaps: [] }, 409, 'Replaced by r2', 'invalid_state');
    });
  });

  it('superseded twice: B r1 after r3 → 409 "Replaced by r3" (the current revision\'s number) [T24; contract 8.1 check 4]', async () => {
    await withStory(async (t, s) => {
      await ok(supplierAct(s.ben, 'quote.revise', B_R3));
      const s1 = await review(t, s.ana);
      await refused(t, s, { revisionId: s.b1.revisionId, snapshotId: s1, acknowledgedGaps: [] }, 409, 'Replaced by r3', 'invalid_state');
      await refused(t, s, { revisionId: s.b2.revisionId, snapshotId: s1, acknowledgedGaps: [] }, 409, 'Replaced by r3', 'invalid_state');
    });
  });

  it('returned: C r1 after a correction request → 409 "Returned for correction"; the column says `canOpen: false` [T24; contract 8.1 check 4, 8.3 `canOpen`]', async () => {
    await withStory(async (t, s) => {
      await ok(correct(t, s.ana, s.c1.revisionId, REASON));
      const s1 = await review(t, s.ana);
      const gaps = await gapIds(s.ana, 'C');
      expect(col(await comparison(s.ana), 'C')).toMatchObject({ canOpen: false, selectable: 'no · Returned for correction' });
      await refused(t, s, { revisionId: s.c1.revisionId, snapshotId: s1, acknowledgedGaps: gaps }, 409, 'Returned for correction', 'invalid_state');
    });
  });

  it('with C returned, B r2 can still be opened from "Correction requested" [contract 8.1 "From"]', async () => {
    await withStory(async (t, s) => {
      await ok(correct(t, s.ana, s.c1.revisionId, REASON));
      const s1 = await review(t, s.ana);
      expect((await buyerCase(s.ana)).case.status).toBe('Correction requested');
      const r = await sendOpen(t, s.ana, { revisionId: s.b2.revisionId, snapshotId: s1, acknowledgedGaps: [] });
      expect(r.status, r.body).toBe(200);
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Discussion open', responsible: 'Ana (A) and Ben (B)' });
    });
  });

  it('withdrawn: C r1 after Cara withdrew → 409 "Withdrawn by the supplier" [T24; contract 8.1 check 4]', async () => {
    await withStory(async (t, s) => {
      await ok(supplierAct(s.cara, 'quote.withdraw', {}));
      const s1 = await review(t, s.ana);
      await refused(t, s, { revisionId: s.c1.revisionId, snapshotId: s1, acknowledgedGaps: [] }, 409, 'Withdrawn by the supplier', 'invalid_state');
    });
  });
});

describe('T2 expiry and the other gates on `room.open`', () => {
  it('expired: at D2 12:00 (C r1\'s validity) → 409 "Validity ended at D2 12:00", no room row [T2; 3.3 G-Validity; contract 8.1 check 4]', async () => {
    await withStory(async (t, s) => {
      const s1 = await review(t, s.ana);
      const gaps = await gapIds(s.ana, 'C');
      await moveClockTo(t, 'D2 12:00');
      await refused(t, s, { revisionId: s.c1.revisionId, snapshotId: s1, acknowledgedGaps: gaps }, 409, 'Validity ended at D2 12:00', 'invalid_state');
      expect(col(await comparison(s.ana), 'C')).toMatchObject({ canOpen: false, selectable: 'no · Validity ended at D2 12:00' });
    });
  });

  it('expired: one minute before the validity ends it still opens; expiry is final afterwards, also with a new review [T2 "final"; contract 8.1 check 4 "also for a quote already expired"]', async () => {
    await withStory(async (t, s) => {
      await moveClockTo(t, 'D2 12:01');
      const s2 = await review(t, s.ana);
      await refused(t, s, { revisionId: s.c1.revisionId, snapshotId: s2, acknowledgedGaps: [] }, 409, 'Validity ended at D2 12:00', 'invalid_state');
    });
    await withStory(async (t, s) => {
      const s1 = await review(t, s.ana);
      const gaps = await gapIds(s.ana, 'C');
      await moveClockTo(t, 'D2 11:59');
      const r = await sendOpen(t, s.ana, { revisionId: s.c1.revisionId, snapshotId: s1, acknowledgedGaps: gaps });
      expect(r.status, r.body).toBe(200);
    });
  });

  it('after the quote deadline but before decide-by, a still valid quote (B r2 at D3 09:00) can be opened [3.3 G-Window "decide-by"; contract 8.3 `can.openDiscussion`]', async () => {
    await withStory(async (t, s) => {
      await moveClockTo(t, 'D3 09:00');
      expect((await buyerCase(s.ana)).can.openDiscussion).toBe(true);
      const s2 = await review(t, s.ana);
      const r = await sendOpen(t, s.ana, { revisionId: s.b2.revisionId, snapshotId: s2, acknowledgedGaps: [] });
      expect(r.status, r.body).toBe(200);
    });
  });

  it('revoked invitation: Ana revoked C → opening C r1 is 409 "Invitation revoked" [3.3 G-Eligibility; contract 8.1 check 4]', async () => {
    await withStory(async (t, s) => {
      await ok(buyerAct(t, s.ana, 'invitation.revoke', { invitationId: s.invC, reason: 'synthetic reason' }));
      const s1 = await review(t, s.ana);
      await refused(t, s, { revisionId: s.c1.revisionId, snapshotId: s1, acknowledgedGaps: [] }, 409, 'Invitation revoked', 'invalid_state');
    });
  });

  it('suspended supplier: Priya suspended C → opening C r1 is 409 "Supplier organization not active"; reinstated, it opens [T25; 3.3 G-Eligibility; contract 8.1 check 4]', async () => {
    await withStory(async (t, s) => {
      const s1 = await review(t, s.ana);
      const gaps = await gapIds(s.ana, 'C');
      const priya = await t.as('priya');
      await ok(act(priya, 'org.suspend', { payload: { orgId: ORG.C, reason: 'synthetic review' } }));
      expect(col(await comparison(s.ana), 'C')).toMatchObject({ canOpen: false, selectable: 'no · Supplier organization not active' });
      await refused(t, s, { revisionId: s.c1.revisionId, snapshotId: s1, acknowledgedGaps: gaps }, 409, 'Supplier organization not active', 'invalid_state');
      await ok(act(priya, 'org.reinstate', { payload: { orgId: ORG.C, reason: 'synthetic review done' } }));
      const s2 = await review(t, s.ana);
      const r = await sendOpen(t, s.ana, { revisionId: s.c1.revisionId, snapshotId: s2, acknowledgedGaps: gaps });
      expect(r.status, r.body).toBe(200);
    });
  });

  it('after decide-by (D4 17:00, quotes valid until D5) → 409 `invalid_state`, no room; `can.openDiscussion` false [T2 "after D4 17:00 nothing is"; 3.3 G-Window; contract 8.1 "safety net"]', async () => {
    const t = await createTestApp();
    try {
      const s = await longStory(t);
      const s1 = await review(t, s.ana);
      await moveClockTo(t, 'D4 17:00');
      const before = await count(t, 'audit_events', "result = 'denied'");
      const r = await sendOpen(t, s.ana, { revisionId: s.b1.revisionId, snapshotId: s1, acknowledgedGaps: [] });
      expect([r.status, r.json().error?.code], r.body).toEqual([409, 'invalid_state']);
      expect(r.json().error.message).toMatch(/Decide-by passed|Not possible: the case is Expired/);
      expect(await count(t, 'audit_events', "result = 'denied'")).toBe(before + 1);
      expect(await count(t, 'rooms')).toBe(0);
      expect((await buyerCase(s.ana)).can.openDiscussion).toBe(false);
    } finally { await t.close(); }
  });

  it('after B r2\'s validity and the request\'s expiry (D3 17:00) → 409, no room [T2 "after D3 17:00 B r2 is not selectable"]', async () => {
    await withStory(async (t, s) => {
      const s1 = await review(t, s.ana);
      await moveClockTo(t, 'D3 17:00');
      const r = await sendOpen(t, s.ana, { revisionId: s.b2.revisionId, snapshotId: s1, acknowledgedGaps: [] });
      expect(r.status, r.body).toBe(409);
      expect(await count(t, 'rooms')).toBe(0);
    });
  });
});
