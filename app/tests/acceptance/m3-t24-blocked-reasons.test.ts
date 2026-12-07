// T24, the m3 part: a correction on a superseded, returned, withdrawn or expired revision → 409 with its blocked reason,
// and the comparison's "Selectable" row shows the same reason (design review part 5.1 T24; 3.3 G-Current "Replaced by
// r2 · Returned for correction · Withdrawn by the supplier", G-Eligibility, G-Validity, G-Window; m3 job file Output
// "Gates with exact texts", T24; contract 7.1 "Refusals of correction.request", 7.3 `selectable`).
// Selecting a revision (`room.open`) is m4: not built, no test here.
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, ORG, act, ok, playStory, supplierAct, buyerAct, moveClockTo, expectOneDenied } from './m2-helpers.js';
import { REASON, B_R3, text, comparison, col, correct, count, buyerCase, expectNothingWritten, longStory } from './m3-helpers.js';

type Story = Awaited<ReturnType<typeof playStory>>;
interface Row {
  name: string; section: string; message: string;
  arrange: (t: TestApp, s: Story) => Promise<unknown>;
  target: (s: Story) => string;
  /** the comparison column to look at, and what its "Selectable" must read (null = the column is gone) */
  column: 'B' | 'C'; selectable: string | null;
}

const ROWS: Row[] = [
  {
    name: 'a superseded revision (B r1, replaced by r2)', section: '3.3 G-Current "Replaced by r2"; T24 "superseded (B r1)"', message: 'Replaced by r2',
    arrange: async () => {}, target: (s) => s.b1.revisionId, column: 'B', selectable: 'yes',
  },
  {
    name: 'a superseded revision after one more revision (B r2, replaced by r3: the real current number)', section: '3.3 G-Current; contract 7.1 "the number is the current revision\'s"', message: 'Replaced by r3',
    arrange: async (_t, s) => ok(supplierAct(s.ben, 'quote.revise', B_R3)), target: (s) => s.b2.revisionId, column: 'B', selectable: 'yes',
  },
  {
    name: 'the oldest revision after two more (B r1 → "Replaced by r3", not r2)', section: 'contract 7.1 "the number is the current revision\'s"', message: 'Replaced by r3',
    arrange: async (_t, s) => ok(supplierAct(s.ben, 'quote.revise', B_R3)), target: (s) => s.b1.revisionId, column: 'B', selectable: 'yes',
  },
  {
    name: 'a returned revision (C r1 after a correction)', section: '3.3 G-Current "Returned for correction"; T24 "returned (C r1 after correction)"', message: 'Returned for correction',
    arrange: async (t, s) => ok(correct(t, s.ana, s.c1.revisionId, REASON)), target: (s) => s.c1.revisionId, column: 'C', selectable: 'no · Returned for correction',
  },
  {
    name: 'a withdrawn quote (B r2, Ben withdrew)', section: '3.3 G-Current "Withdrawn by the supplier"; T24 "withdrawn revision"', message: 'Withdrawn by the supplier',
    arrange: async (_t, s) => ok(supplierAct(s.ben, 'quote.withdraw', { reason: 'synthetic' })), target: (s) => s.b2.revisionId, column: 'B', selectable: 'no · Withdrawn by the supplier',
  },
  {
    name: 'an expired quote (C r1, validity ended at D2 12:00)', section: '3.3 G-Validity "Validity ended at D2 12:00"; contract 6.3 "Quote expired"', message: 'Quote expired',
    arrange: async (t) => moveClockTo(t, 'D2 12:00'), target: (s) => s.c1.revisionId, column: 'C', selectable: 'no · Validity ended at D2 12:00',
  },
  {
    name: 'a quote whose invitation was revoked (C)', section: '3.3 G-Eligibility "Invitation revoked"; contract 7.1 refusals', message: 'Invitation revoked',
    arrange: async (t, s) => ok(buyerAct(t, s.ana, 'invitation.revoke', { invitationId: s.invC, reason: 'synthetic revoke' })), target: (s) => s.c1.revisionId, column: 'C', selectable: null,
  },
  {
    name: 'a quote of a suspended supplier organization (C)', section: '3.3 G-Eligibility "Supplier organization not active"; T25', message: 'Supplier organization not active',
    arrange: async (t) => ok(act(await t.as('priya'), 'org.suspend', { payload: { orgId: ORG.C, reason: 'synthetic suspension' } })), target: (s) => s.c1.revisionId, column: 'C', selectable: 'no · Supplier organization not active',
  },
];

describe('T24 m3: `correction.request` on a revision that is not current, valid and live → 409 with its blocked reason', () => {
  for (const row of ROWS) {
    it(`${row.name} → 409 "${row.message}": one denied audit event, no outbox, no correction row; "Selectable" reads ${row.selectable === null ? '(no column)' : `"${row.selectable}"`} [${row.section}]`, async () => {
      const t = await createTestApp();
      try {
        const s = await playStory(t);
        await row.arrange(t, s);
        const before = await count(t, 'correction_requests');
        await expectNothingWritten(t, () => expectOneDenied(t, () => correct(t, s.ana, row.target(s), 'Synthetic: please restate.'), 409, row.message, 'invalid_state'));
        expect(await count(t, 'correction_requests')).toBe(before);
        const cmp = await comparison(s.ana);
        const c = col(cmp, row.column);
        if (row.selectable === null) {
          expect(c).toBeUndefined();
          expect(cmp.columns.map((x: any) => x.letter)).toEqual(['B']);
        } else {
          expect(c.selectable).toBe(row.selectable);
          expect(c.blocked).toBe(row.selectable.startsWith('no'));
          if (c.blocked) expect(c.canReturn).toBe(false);
          expect(text((await s.ana.get(`/cases/${CASE_1}`)).body)).toContain(row.selectable);
        }
      } finally { await t.close(); }
    });
  }

  it('the superseded B r1 shows in the history of B\'s column as "r1 superseded", never as a column of its own [contract 7.3 `history`; one column per quote]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      const cmp = await comparison(s.ana);
      expect(cmp.columns.map((c: any) => c.revision.id)).not.toContain(s.b1.revisionId);
      expect(col(cmp, 'B').history).toEqual(['r1 superseded']);
      await ok(supplierAct(s.ben, 'quote.revise', B_R3));
      expect(col(await comparison(s.ana), 'B').history).toEqual(['r1 superseded', 'r2 superseded']);
    } finally { await t.close(); }
  });

  it('a withdrawn and an expired quote keep their column (blocked), with the other column untouched [contract 7.3 "one per quote whose invitation is not revoked"]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await ok(supplierAct(s.ben, 'quote.withdraw', { reason: 'synthetic' }));
      let cmp = await comparison(s.ana);
      expect(cmp.columns.map((c: any) => [c.letter, c.blocked])).toEqual([['B', true], ['C', false]]);
      await moveClockTo(t, 'D2 12:00');
      // the request may have expired with no live quote left (contract 6.4): the buyer can still read the comparison
      cmp = await comparison(s.ana);
      expect(cmp.columns.map((c: any) => [c.letter, c.selectable])).toEqual([['B', 'no · Withdrawn by the supplier'], ['C', 'no · Validity ended at D2 12:00']]);
    } finally { await t.close(); }
  });

  it('a revision id that is not on this case → 404, nothing written [contract 7.1 "revision id not on this case → 404"]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await expectNothingWritten(t, () => expectOneDenied(t, () => correct(t, s.ana, '00000000-0000-4000-8000-00000000dead', REASON), 404, 'Not found', 'not_found'));
    } finally { await t.close(); }
  });

  it('reinstating the supplier organization lifts the block: the same correction then succeeds [3.3 G-Eligibility; contract 6.2 org.reinstate]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      const priya = await t.as('priya');
      await ok(act(priya, 'org.suspend', { payload: { orgId: ORG.C, reason: 'synthetic suspension' } }));
      await expectOneDenied(t, () => correct(t, s.ana, s.c1.revisionId, REASON), 409, 'Supplier organization not active', 'invalid_state');
      await ok(act(priya, 'org.reinstate', { payload: { orgId: ORG.C, reason: 'synthetic reinstatement' } }));
      expect(col(await comparison(s.ana), 'C').selectable).toBe('yes, with 3 gaps to acknowledge');
      expect((await ok(correct(t, s.ana, s.c1.revisionId, REASON))).result.quoteStatus).toBe('correction_requested');
    } finally { await t.close(); }
  });
});

describe('T24 m3: `correction.request` and decide-by (G-Window)', () => {
  it('one minute before decide-by (D4 16:59) a correction is still accepted [3.3 G-Window "until decide-by"; contract 7.1 refusal order]', async () => {
    const t = await createTestApp();
    try {
      const s = await longStory(t);
      await moveClockTo(t, 'D4 16:59');
      expect((await buyerCase(s.ana)).can).toMatchObject({ requestCorrection: true, snapshot: true });
      expect((await ok(correct(t, s.ana, s.c1.revisionId, REASON))).result.quoteStatus).toBe('correction_requested');
    } finally { await t.close(); }
  });

  it('at decide-by (D4 17:00) a correction → 409, one denied audit, nothing written; `can.requestCorrection` and `can.snapshot` are false [3.3 G-Window "Decide-by passed"; contract 7.1; 6.4 the sweep expires the request at decide-by]', async () => {
    const t = await createTestApp();
    try {
      const s = await longStory(t);
      await moveClockTo(t, 'D4 17:00');
      const r = await correct(t, s.ana, s.c1.revisionId, REASON);
      // Contract 7.1 lists "Decide-by passed"; at decide-by the sweep has also set the case to "Expired", which is not one
      // of the three allowed "From" states. Either way it must be a 409 invalid_state. The message observed is reported.
      console.log(`[T24 observation] correction.request at decide-by → ${r.status} "${r.json().error?.message}" (case status: ${(await buyerCase(s.ana)).case.status})`);
      expect([r.status, r.json().error?.code], r.body).toEqual([409, 'invalid_state']);
      expect(await count(t, 'correction_requests')).toBe(0);
      expect((await buyerCase(s.ana)).can).toMatchObject({ requestCorrection: false, snapshot: false });
      const [a] = await t.sqlAdmin('select action, result, status_code from audit_events order by id desc limit 1');
      expect(a).toEqual({ action: 'correction.request', result: 'denied', status_code: 409 });
    } finally { await t.close(); }
  });
});
