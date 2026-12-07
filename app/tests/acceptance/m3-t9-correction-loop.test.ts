// T9 correction loop (design review part 5.1 T9; 3.4 sketch "Correction loop (Cara)"; 4.2 quote states
// "under_review → correction_requested → under_review", gap "closed_by_revision"; 4.3 "Correction once per revision",
// "Revisions immutable … (also on corrections)"; m3 job file Task 4 to 6, Output T9; contract 7.1, 7.2, 7.3; data model
// `correction_requests`). The JARVIS revision-comparison task of T9 is m5: not built, no test here.
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { CASE_1, ORG, C_FULL, ok, moveClockTo, playStory, supplierAct, caseVersion, invVersion, expectOneOk, expectOneDenied, expectDbRefuses } from './m2-helpers.js';
import { REASON, text, ribbonOf, comparison, col, correct, count, buyerCase, expectNothingWritten } from './m3-helpers.js';

describe('T9 the correction loop: Ana returns C r1, Cara answers with r2', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client; let s: Awaited<ReturnType<typeof playStory>>;
  let r1Before: any; let correctionId = ''; let r2: any;
  const revRow = async (id: string) => (await t.sqlAdmin('select id, quote_id, revision_no, unit_price::text as unit_price, goods_total::text as goods_total, freight::text as freight, insurance, tax_status, valid_until, submitted_at, submitted_by from quote_revisions where id = $1', [id]))[0];
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); ({ ana, ben, cara } = s); r1Before = await revRow(s.c1.revisionId); });
  afterAll(async () => { await t.close(); });

  it('before the correction: both columns can be returned (`canReturn`), no revision carries a correction [contract 7.3 `column`, `correction: null`; job file "any current, valid quote"]', async () => {
    const cmp = await comparison(ana);
    expect(cmp.columns.map((c: any) => [c.letter, c.canReturn])).toEqual([['B', true], ['C', true]]);
    const quotes = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes;
    for (const q of quotes) for (const r of q.revisions) expect(r.correction).toBeNull();
  });

  it('a correction without a reason → 422, one denied audit event, nothing saved [4.3 reason NOT NULL; contract 7.1 "422 for a missing … reason"]', async () => {
    await expectNothingWritten(t, () => expectOneDenied(t, () => correct(t, ana, s.c1.revisionId, null), 422, undefined, 'invalid_input'));
  });

  it('a correction with an empty reason → 422, nothing saved [contract 7.1 payload "reason: 1–500"]', async () => {
    await expectNothingWritten(t, () => expectOneDenied(t, () => correct(t, ana, s.c1.revisionId, ''), 422, undefined, 'invalid_input'));
  });

  it('a correction with a reason of 501 characters → 422, nothing saved [contract 7.1 "too long reason"]', async () => {
    await expectNothingWritten(t, () => expectOneDenied(t, () => correct(t, ana, s.c1.revisionId, 'x'.repeat(501)), 422, undefined, 'invalid_input'));
  });

  it('Ana returns C r1 with a reason → 200: one audit, one `correction.requested` outbox event; quote `correction_requested`; invitation version + 1; case version + 1 [T9; contract 7.1 correction.request]', async () => {
    const caseBefore = await caseVersion(t);
    const invBefore = await invVersion(cara);
    const r = (await expectOneOk(t, () => correct(t, ana, s.c1.revisionId, REASON), 'correction.request', 'correction.requested', 'ana')).json();
    expect(r).toMatchObject({ ok: true, action: 'correction.request', caseId: CASE_1, caseVersion: caseBefore + 1 });
    expect(r.result).toMatchObject({ caseId: CASE_1, status: 'Correction requested', quoteId: s.c1.quoteId, revisionId: s.c1.revisionId, quoteStatus: 'correction_requested', invitationVersion: invBefore + 1 });
    correctionId = r.result.correctionId;
    expect(await t.sqlAdmin('select id, revision_id, quote_id, case_id, supplier_org_id, reason, requested_by from correction_requests')).toEqual([
      { id: correctionId, revision_id: s.c1.revisionId, quote_id: s.c1.quoteId, case_id: CASE_1, supplier_org_id: ORG.C, reason: REASON, requested_by: t.personas.ana.userId },
    ]);
    expect((await t.sqlAdmin('select status, current_revision_no from quotes where id = $1', [s.c1.quoteId]))[0]).toEqual({ status: 'correction_requested', current_revision_no: 1 });
    expect(await invVersion(cara)).toBe(invBefore + 1);
  });

  it('the case reads "Correction requested · Cara (C) · Submit revised quote", gaps still 3 [T9; contract 7.2; 4.2 "Correction requested | That supplier"]', async () => {
    expect((await buyerCase(ana)).case).toMatchObject({ status: 'Correction requested', responsible: 'Cara (C)', nextAction: 'Submit revised quote', gaps: 3 });
    const rb = ribbonOf((await ana.get(`/cases/${CASE_1}`)).body);
    expect(rb).toContain('Correction requested · Cara (C) · Submit revised quote ·');
    expect(rb).toContain('gaps 3');
    expect((await ana.get('/api/cases')).json().cases[0]).toMatchObject({ status: 'Correction requested', responsible: 'Cara (C)', nextAction: 'Submit revised quote' });
  });

  it('the buyer\'s page does not call "Correction requested" a final state [4.2 "Correction requested | That supplier | Submit revised quote"]', async () => {
    expect(text((await ana.get(`/cases/${CASE_1}`)).body)).not.toMatch(/final, no further steps/i);
  });

  it('the control tower shows the same status and responsible, as metadata [contract 7.2 "buyer\'s view, control tower"]', async () => {
    const cases = (await (await t.as('priya')).get('/api/tower/cases')).json().cases;
    expect(cases[0]).toMatchObject({ caseId: CASE_1, status: 'Correction requested', responsible: 'Cara (C)', gaps: 3 });
  });

  it('r1 is kept unchanged: every stored field of C r1 is as submitted, and it is still the current revision [T9 "r1 kept"; 4.3 "Revisions immutable"; contract 7.1 "stays as submitted"]', async () => {
    expect(await revRow(s.c1.revisionId)).toEqual(r1Before);
    expect(await count(t, 'quote_revisions', 'quote_id = $1', [s.c1.quoteId])).toBe(1);
    expect((await t.sqlAdmin('select status from gaps where revision_id = $1 order by field', [s.c1.revisionId])).map((g: any) => g.status)).toEqual(['open', 'open', 'open']);
  });

  it('the database refuses to change or delete the returned revision [4.3 "trigger refuses UPDATE/DELETE"]', async () => {
    await expectDbRefuses(t, `update quote_revisions set freight = 140.00 where id = $1`, [s.c1.revisionId]);
    await expectDbRefuses(t, `delete from quote_revisions where id = $1`, [s.c1.revisionId]);
    expect(await revRow(s.c1.revisionId)).toEqual(r1Before);
  });

  it('r1 is marked returned for the buyer: the revision carries `correction { id, reason, requestedAt }`, the quote is `correction_requested` with the label "Returned for correction" [contract 7.3]', async () => {
    const q = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((x: any) => x.supplierOrgId === ORG.C);
    expect([q.status, q.label]).toEqual(['correction_requested', 'Returned for correction']);
    expect(q.revisions).toHaveLength(1);
    expect(q.revisions[0].correction).toMatchObject({ id: correctionId, reason: REASON });
    expect(q.revisions[0].correction.requestedAt).toBeTruthy();
    const one = (await ana.get(`/api/revisions/${s.c1.revisionId}`)).json().revision;
    expect(one.correction).toMatchObject({ id: correctionId, reason: REASON });
    const b = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((x: any) => x.supplierOrgId === ORG.B);
    for (const r of b.revisions) expect(r.correction).toBeNull();
  });

  it('the comparison column of C reads "no · Returned for correction", blocked, not returnable again; B is untouched [contract 7.3 `selectable`; 3.3 G-Current]', async () => {
    const cmp = await comparison(ana);
    expect(col(cmp, 'C')).toMatchObject({ selectable: 'no · Returned for correction', blocked: true, canReturn: false, knownTotal: null });
    expect(col(cmp, 'C').revision.revisionNo).toBe(1);
    expect(col(cmp, 'B')).toMatchObject({ selectable: 'yes', blocked: false, canReturn: true, knownTotal: '49870.20' });
    expect(text((await ana.get(`/cases/${CASE_1}`)).body)).toContain('Returned for correction');
  });

  it('a second correction on the same revision → 409 "Returned for correction": one denied audit, no outbox, still one row [T9 "correction twice → 409"; 4.3 "Correction once per revision"]', async () => {
    await expectNothingWritten(t, () => expectOneDenied(t, () => correct(t, ana, s.c1.revisionId, 'synthetic second request'), 409, 'Returned for correction', 'invalid_state'));
    expect(await count(t, 'correction_requests')).toBe(1);
  });

  it('Cara sees her own wording: "Correction requested · Cara (you) · Submit revised quote", deadline = decide-by, `can.revise` true [T9; contract 7.2 "Supplier\'s view"]', async () => {
    const v = (await cara.get(`/api/cases/${CASE_1}`)).json();
    expect(v.role).toBe('supplier');
    expect(v.case).toMatchObject({ status: 'Correction requested', responsible: 'Cara (you)', nextAction: 'Submit revised quote', gaps: 3 });
    expect(JSON.stringify(v.case.deadline)).toMatch(/D4 17:00|2027-01-08T17:00/);
    expect(v.can).toMatchObject({ submit: false, revise: true });
    expect((await cara.get('/api/cases')).json().cases[0]).toMatchObject({ status: 'Correction requested', responsible: 'Cara (you)', nextAction: 'Submit revised quote' });
  });

  it('Cara sees the buyer\'s reason on her own revision (API) and on her page (`correction-reason`), with "Your r1 is kept as submitted (returned, not selectable)." [T9; 3.4 sketch "Correction loop (Cara)"; contract 7.3]', async () => {
    const q = (await cara.get(`/api/cases/${CASE_1}/quotes`)).json().quotes;
    expect(q).toHaveLength(1);
    expect(q[0].revisions[0].correction).toMatchObject({ id: correctionId, reason: REASON });
    const page = (await cara.get(`/cases/${CASE_1}`)).body;
    expect(page).toContain('data-testid="correction-reason"');
    const tx = text(page);
    expect(tx).toContain(REASON);
    expect(tx).toContain('Your r1 is kept as submitted (returned, not selectable).');
    expect(ribbonOf(page)).toContain('Correction requested · Cara (you) · Submit revised quote');
    expect(tx).toContain('Submit revision 2 as Velmora Metals (C)');
  });

  it('Ben\'s view does not move: "Quote under review · Ana (buyer) · Waiting for the buyer", same invitation version [contract 7.1 "about that supplier only"]', async () => {
    const v = (await ben.get(`/api/cases/${CASE_1}`)).json();
    expect(v.case).toMatchObject({ status: 'Quote under review', responsible: 'Ana (buyer)', nextAction: 'Waiting for the buyer', gaps: 0 });
    expect(await count(t, 'invitations', 'supplier_org_id = $1 and version = $2', [ORG.B, v.case.version])).toBe(1);
  });

  it('Cara\'s r2 → 200: revision 2, no gaps, quote back to `under_review`, one audit and one `quote.revised` outbox event [T9 "r2 closes the gaps"; contract 7.1 quote.revise (answer)]', async () => {
    const r = (await expectOneOk(t, () => supplierAct(cara, 'quote.revise', C_FULL), 'quote.revise', 'quote.revised', 'cara')).json();
    r2 = r.result;
    expect(r2).toMatchObject({ quoteId: s.c1.quoteId, revisionNo: 2, goodsTotal: '49650.30', gaps: [], quoteStatus: 'under_review' });
    expect((await t.sqlAdmin('select status, current_revision_no from quotes where id = $1', [s.c1.quoteId]))[0]).toEqual({ status: 'under_review', current_revision_no: 2 });
  });

  it('the three gaps of r1 are `closed_by_revision`; r2 has no gap row [T9; 4.2 gap "open → closed_by_revision"]', async () => {
    expect((await t.sqlAdmin('select field, status from gaps where revision_id = $1 order by field', [s.c1.revisionId]))).toEqual([
      { field: 'freight', status: 'closed_by_revision' }, { field: 'insurance', status: 'closed_by_revision' }, { field: 'tax', status: 'closed_by_revision' },
    ]);
    expect(await count(t, 'gaps', 'revision_id = $1', [r2.revisionId])).toBe(0);
    expect(await count(t, 'gaps', `status = 'open'`)).toBe(0);
  });

  it('the case reads "Revised quote under review · Ana (A) · Compare and decide", gaps 0 [T9; contract 7.2; job file Task 6]', async () => {
    expect((await buyerCase(ana)).case).toMatchObject({ status: 'Revised quote under review', responsible: 'Ana (A)', nextAction: 'Compare and decide', gaps: 0 });
    const rb = ribbonOf((await ana.get(`/cases/${CASE_1}`)).body);
    expect(rb).toContain('Revised quote under review · Ana (A) · Compare and decide ·');
    expect(rb).toContain('gaps 0');
  });

  it('the buyer\'s page does not call "Revised quote under review" a final state [4.2 "Revised quote under review | Buyer | Compare and decide"]', async () => {
    expect(text((await ana.get(`/cases/${CASE_1}`)).body)).not.toMatch(/final, no further steps/i);
  });

  it('r1 is still stored as submitted after r2, with its correction; r2 carries none; the correction row is unchanged [T9 "r1 kept and returned"; contract 7.3]', async () => {
    expect(await revRow(s.c1.revisionId)).toEqual(r1Before);
    const q = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((x: any) => x.supplierOrgId === ORG.C);
    const byNo = Object.fromEntries(q.revisions.map((r: any) => [r.revisionNo, r]));
    expect(byNo[1].correction).toMatchObject({ id: correctionId, reason: REASON });
    expect([byNo[1].freight, byNo[1].insurance, byNo[1].taxStatus]).toEqual([null, null, null]);
    expect(byNo[2].correction).toBeNull();
    expect([byNo[2].state, byNo[2].freight, byNo[2].goodsPlusFreight]).toEqual(['current', '140.00', '49790.30']);
    expect(q.status).toBe('under_review');
    expect(await count(t, 'correction_requests')).toBe(1);
  });

  it('Cara is back to "Quote under review · Ana (buyer) · Waiting for the buyer", gaps 0, and still sees why r1 was returned [contract 7.2 "After the answer"]', async () => {
    const v = (await cara.get(`/api/cases/${CASE_1}`)).json();
    expect(v.case).toMatchObject({ status: 'Quote under review', responsible: 'Ana (buyer)', nextAction: 'Waiting for the buyer', gaps: 0 });
    const q = (await cara.get(`/api/cases/${CASE_1}/quotes`)).json().quotes[0];
    expect(q.revisions.find((r: any) => r.revisionNo === 1).correction.reason).toBe(REASON);
  });

  it('the answered r1 can still not be returned again → 409 "Replaced by r2" [contract 7.1 refusals; 4.3 "Correction once per revision"]', async () => {
    await expectOneDenied(t, () => correct(t, ana, s.c1.revisionId, 'synthetic'), 409, 'Replaced by r2', 'invalid_state');
    expect(await count(t, 'correction_requests')).toBe(1);
  });

  it('the new revision r2 can be returned in its turn (once per revision, not once per quote): case "Correction requested" again [job file "once per revision"; 4.2 quote states]', async () => {
    const r = (await ok(correct(t, ana, r2.revisionId, 'Synthetic: please confirm the delivery window.'))).result;
    expect(r).toMatchObject({ status: 'Correction requested', revisionId: r2.revisionId, quoteStatus: 'correction_requested' });
    expect(await count(t, 'correction_requests')).toBe(2);
    expect((await buyerCase(ana)).case).toMatchObject({ status: 'Correction requested', responsible: 'Cara (C)', gaps: 0 });
    expect(col(await comparison(ana), 'C').history).toEqual(expect.arrayContaining(['r1 returned for correction']));
  });
});

describe('T9 database rules of `correction_requests`', () => {
  let t: TestApp; let s: Awaited<ReturnType<typeof playStory>>; let id = '';
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); id = (await ok(correct(t, s.ana, s.c1.revisionId, REASON))).result.correctionId; });
  afterAll(async () => { await t.close(); });

  it('`revision_id` is UNIQUE at database level (a unique constraint or index on that one column) [4.3 "Correction once per revision: correction_requests.revision_id UNIQUE"]', async () => {
    const idx = await t.sqlAdmin(`select indexdef from pg_indexes where tablename = 'correction_requests'`);
    expect(idx.map((i: any) => i.indexdef).filter((d: string) => /UNIQUE/i.test(d) && /\(revision_id\)/.test(d))).toHaveLength(1);
  });

  it('the database refuses a second row for the same revision [4.3 "Correction once per revision"]', async () => {
    await expectDbRefuses(t, `insert into correction_requests (id, revision_id, quote_id, case_id, supplier_org_id, reason, requested_at, requested_by)
      select gen_random_uuid(), revision_id, quote_id, case_id, supplier_org_id, 'synthetic second', requested_at, requested_by from correction_requests where id = $1`, [id]);
    expect(await count(t, 'correction_requests')).toBe(1);
  });

  it('`reason` is NOT NULL in the database [4.3 "reason NOT NULL"]', async () => {
    const [c] = await t.sqlAdmin(`select is_nullable from information_schema.columns where table_name = 'correction_requests' and column_name = 'reason'`);
    expect(c.is_nullable).toBe('NO');
    // on Ben's current revision, so that only the missing reason can be the cause
    await expectDbRefuses(t, `insert into correction_requests (id, revision_id, quote_id, case_id, supplier_org_id, reason, requested_at, requested_by)
      values (gen_random_uuid(), $1, $2, $3, $4, null, now_demo(), $5)`, [s.b2.revisionId, s.b2.quoteId, CASE_1, ORG.B, t.personas.ana.userId]);
    expect(await count(t, 'correction_requests')).toBe(1);
  });

  for (const [name, sql] of [
    ['UPDATE of the reason', `update correction_requests set reason = 'synthetic changed' where id = $1`],
    ['UPDATE of the revision', `update correction_requests set revision_id = gen_random_uuid() where id = $1`],
    ['DELETE', `delete from correction_requests where id = $1`],
  ] as const) {
    it(`the database refuses ${name} on a correction request (immutable) [4.3 "Revisions immutable … (also on corrections …)"; data model]`, async () => {
      await expectDbRefuses(t, sql, [id]);
      expect(await t.sqlAdmin('select id, reason, revision_id from correction_requests')).toEqual([{ id, reason: REASON, revision_id: s.c1.revisionId }]);
    });
  }

  it('the database refuses TRUNCATE on `correction_requests` [data model "triggers refuse UPDATE, DELETE, TRUNCATE"]', async () => {
    await expectDbRefuses(t, 'truncate correction_requests');
    expect(await count(t, 'correction_requests')).toBe(1);
  });
});

describe('T9 two corrections open at once', () => {
  it('B and C both returned: the case names the earliest open correction\'s supplier; after one answer it stays "Correction requested" for the other; after both "Revised quote under review" [contract 7.2 "the earliest open correction if several"; 7.1 quote.revise]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await ok(correct(t, s.ana, s.c1.revisionId, REASON));
      await moveClockTo(t, 'D1 12:00'); // so that "earliest" is not a tie
      await ok(correct(t, s.ana, s.b2.revisionId, 'Synthetic: please restate the freight.'));
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Correction requested', responsible: 'Cara (C)', nextAction: 'Submit revised quote' });
      await ok(supplierAct(s.cara, 'quote.revise', C_FULL));
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Correction requested', responsible: 'Ben (B)', nextAction: 'Submit revised quote', gaps: 0 });
      await ok(supplierAct(s.ben, 'quote.revise', { ...C_FULL, unitPrice: '49.80', freight: '110.00' }));
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Revised quote under review', responsible: 'Ana (A)', nextAction: 'Compare and decide', gaps: 0 });
    } finally { await t.close(); }
  });
});
