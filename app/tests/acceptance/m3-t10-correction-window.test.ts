// T10, the m3 rows: after the quote deadline a free revision is refused, an answer to an open correction is accepted
// until decide-by (design review part 5.1 T10; 3.3 G-Window "before quote deadline: free revisions; after: only answers
// to a correction, until decide-by [A11]"; 4.3 "Revision window"; m3 job file Task 7, Output T10; contract 7.1
// quote.revise (answer), "G-Window for the supplier", 7.2 supplier's view). The m2 rows are in m2-t10-revision-window.
// SYNTHETIC DEMO: synthetic personas, lot and prices only. Lot: quote deadline D2 17:00, decide by D4 17:00.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { CASE_1, ORG, B_R1, C_FULL, ok, playStory, supplierAct, moveClockTo, expectOneOk, expectOneDenied, expectDbRefuses } from './m2-helpers.js';
import { REASON, correct, count, buyerCase, expectNothingWritten, longStory } from './m3-helpers.js';

const B_LONG = { ...B_R1, validUntil: 'D5' };
const C_ANSWER = { ...C_FULL, validUntil: 'D5' };
const can = async (c: Client) => (await c.get(`/api/cases/${CASE_1}`)).json().can;
const supplierCase = async (c: Client) => (await c.get(`/api/cases/${CASE_1}`)).json().case;

describe('T10 m3: the correction window between the quote deadline (D2 17:00) and decide-by (D4 17:00)', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client; let s: Awaited<ReturnType<typeof longStory>>;
  beforeAll(async () => { t = await createTestApp(); s = await longStory(t); ({ ana, ben, cara } = s); });
  afterAll(async () => { await t.close(); });

  it('before the deadline, with a correction open on C r1: Cara `can.revise` true, Ben `can.revise` true (free revision) [contract 6.2; 7.2]', async () => {
    await ok(correct(t, ana, s.c1.revisionId, REASON));
    expect(await can(cara)).toMatchObject({ revise: true, submit: false });
    expect(await can(ben)).toMatchObject({ revise: true });
  });

  it('at the quote deadline (D2 17:00) the request stays open: case "Correction requested", deadline now decide-by [contract 6.4; 7.2]', async () => {
    await moveClockTo(t, 'D2 17:00');
    const c = (await buyerCase(ana)).case;
    expect(c).toMatchObject({ status: 'Correction requested', responsible: 'Cara (C)', nextAction: 'Submit revised quote' });
    expect(JSON.stringify(c.deadline)).toMatch(/D4 17:00|2027-01-08T17:00/);
    expect((await t.sqlAdmin('select status from rfqs'))[0].status).toBe('open');
  });

  it('at the deadline Ben\'s free revision → 409 "Quote deadline passed": one denied audit, no outbox, no row; `can.revise` false [T10; 3.3 G-Window; contract 7.1 "a free revision is Quote deadline passed"]', async () => {
    await expectNothingWritten(t, () => expectOneDenied(t, () => supplierAct(ben, 'quote.revise', { ...B_LONG, unitPrice: '49.90' }), 409, 'Quote deadline passed', 'invalid_state'));
    expect(await can(ben)).toMatchObject({ revise: false, submit: false });
  });

  it('at the deadline Cara, with the open correction, still has `can.revise` true and the status "Correction requested · Cara (you) · Submit revised quote", deadline decide-by [contract 7.2 "can.revise: true until decide-by"]', async () => {
    expect(await can(cara)).toMatchObject({ revise: true });
    const c = await supplierCase(cara);
    expect(c).toMatchObject({ status: 'Correction requested', responsible: 'Cara (you)', nextAction: 'Submit revised quote' });
    expect(JSON.stringify(c.deadline)).toMatch(/D4 17:00|2027-01-08T17:00/);
  });

  it('after the deadline (D3 09:00) Cara\'s answer to the correction → 200: r2, one audit, one `quote.revised` outbox event; case "Revised quote under review", gaps 0 [T10 "an answer to an open correction succeeds until decide-by"; A11]', async () => {
    await moveClockTo(t, 'D3 09:00');
    const r = (await expectOneOk(t, () => supplierAct(cara, 'quote.revise', C_ANSWER), 'quote.revise', 'quote.revised', 'cara')).json().result;
    expect(r).toMatchObject({ revisionNo: 2, quoteStatus: 'under_review', gaps: [] });
    expect((await buyerCase(ana)).case).toMatchObject({ status: 'Revised quote under review', responsible: 'Ana (A)', nextAction: 'Compare and decide', gaps: 0 });
  });

  it('the answer was one revision only: Cara\'s next (free) revision → 409 "Quote deadline passed", `can.revise` false again [T10; 4.3 "after it only if quote correction_requested"]', async () => {
    await expectNothingWritten(t, () => expectOneDenied(t, () => supplierAct(cara, 'quote.revise', { ...C_ANSWER, unitPrice: '49.60' }), 409, 'Quote deadline passed', 'invalid_state'));
    expect(await can(cara)).toMatchObject({ revise: false });
    expect(await count(t, 'quote_revisions', 'quote_id = $1', [s.c1.quoteId])).toBe(2);
  });

  it('the database trigger also refuses a free revision row after the deadline (second layer) [4.3 "Revision window" insert trigger]', async () => {
    await expectDbRefuses(t, `insert into quote_revisions (id, quote_id, revision_no, rfq_id, currency, price_basis, unit_price, goods_total, freight, insurance, tax_status, valid_until, submitted_at, submitted_by)
      select gen_random_uuid(), quote_id, 9, rfq_id, currency, price_basis, unit_price, goods_total, freight, insurance, tax_status, valid_until, now_demo(), submitted_by from quote_revisions where id = $1`, [s.b1!.revisionId]);
    expect(await count(t, 'quote_revisions', 'quote_id = $1', [s.b1!.quoteId])).toBe(1);
  });

  it('after the deadline Ana may still return a quote (Ben\'s r1): then Ben `can.revise` true and his answer → 200 [contract 7.1 correction.request refused only at decide-by; G-Window]', async () => {
    await ok(correct(t, ana, s.b1!.revisionId, 'Synthetic: please restate the freight.'));
    expect(await can(ben)).toMatchObject({ revise: true });
    expect(await supplierCase(ben)).toMatchObject({ status: 'Correction requested', responsible: 'Ben (you)', nextAction: 'Submit revised quote' });
    await moveClockTo(t, 'D4 16:59');
    const r = (await ok(supplierAct(ben, 'quote.revise', { ...B_LONG, freight: '130.00' }))).result;
    expect(r).toMatchObject({ revisionNo: 2, quoteStatus: 'under_review' });
  });
});

describe('T10 m3: at decide-by the correction window closes', () => {
  let t: TestApp; let ana: Client; let cara: Client; let s: Awaited<ReturnType<typeof longStory>>;
  beforeAll(async () => { t = await createTestApp(); s = await longStory(t); ({ ana, cara } = s); await ok(correct(t, ana, s.c1.revisionId, REASON)); });
  afterAll(async () => { await t.close(); });

  it('one minute before decide-by (D4 16:59) Cara still has `can.revise` true [contract 7.2]', async () => {
    await moveClockTo(t, 'D4 16:59');
    expect(await can(cara)).toMatchObject({ revise: true });
  });

  it('at decide-by (D4 17:00) Cara\'s answer → 409 "Decide-by passed": one denied audit, no outbox, no r2 [T10; 3.3 G-Window "Decide-by passed"; contract 7.1 "also when the sweep has already expired the request"]', async () => {
    await moveClockTo(t, 'D4 17:00');
    await expectNothingWritten(t, () => expectOneDenied(t, () => supplierAct(cara, 'quote.revise', C_ANSWER), 409, 'Decide-by passed', 'invalid_state'));
    expect(await count(t, 'quote_revisions', 'quote_id = $1', [s.c1.quoteId])).toBe(1);
  });

  it('at decide-by `can.revise` is false for Cara and nothing more can be done [contract 7.2 "until decide-by"]', async () => {
    expect(await can(cara)).toEqual({ submit: false, revise: false, withdraw: false });
    expect((await supplierCase(cara)).nextAction).toBe('none');
  });

  it('after decide-by (D5 09:00) the answer is still "Decide-by passed" or, once the quote\'s own validity ended at D5, "Quote expired"; never accepted [contract 7.1 G-Window; 6.3 G-Validity]', async () => {
    await moveClockTo(t, 'D5 09:00');
    const r = await supplierAct(cara, 'quote.revise', C_ANSWER);
    expect(r.status).toBe(409);
    expect(['Decide-by passed', 'Quote expired', 'The request is not open']).toContain(r.json().error.message);
    expect(await count(t, 'quote_revisions', 'quote_id = $1', [s.c1.quoteId])).toBe(1);
  });
});

describe('T10 m3: an expired quote stays final, also with an open correction', () => {
  let t: TestApp; let s: Awaited<ReturnType<typeof playStory>>;
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); await ok(correct(t, s.ana, s.c1.revisionId, REASON)); });
  afterAll(async () => { await t.close(); });

  it('one minute before C r1\'s validity ends (D2 11:59) Cara `can.revise` is true [contract 7.2]', async () => {
    await moveClockTo(t, 'D2 11:59');
    expect(await can(s.cara)).toMatchObject({ revise: true });
  });

  it('at D2 12:00 the returned quote expires; Cara\'s answer → 409 "Quote expired": one denied audit, no outbox, no r2 [T10; contract 7.1 "An expired quote stays final (Quote expired), also with an open correction"; A15]', async () => {
    const adv = (await moveClockTo(t, 'D2 12:00')).json();
    expect(adv.result.expired).toBe(1);
    expect((await t.sqlAdmin('select status from quotes where id = $1', [s.c1.quoteId]))[0].status).toBe('expired');
    await expectNothingWritten(t, () => expectOneDenied(t, () => supplierAct(s.cara, 'quote.revise', C_FULL), 409, 'Quote expired', 'invalid_state'));
    expect(await count(t, 'quote_revisions', 'quote_id = $1', [s.c1.quoteId])).toBe(1);
  });

  it('`can.revise` is false and Cara reads "Quote expired · none" [contract 6.2 supplier status table; 7.1]', async () => {
    expect(await can(s.cara)).toEqual({ submit: false, revise: false, withdraw: false });
    expect(await supplierCase(s.cara)).toMatchObject({ status: 'Quote expired', nextAction: 'none', gaps: 0 });
  });

  it('the case no longer waits for Cara: with B r2 live and no open correction on a live quote it is "Quotes under review · Ana (A)", gaps 0 [contract 7.2 "≥ 1 live quote has an open correction"]', async () => {
    expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Quotes under review', responsible: 'Ana (A)', nextAction: 'Compare and decide', gaps: 0 });
  });
});

describe('T10 m3: the only quote on the request is returned', () => {
  it('Cara alone quoted and was returned: past the quote deadline the request is still open and her answer is accepted [3.3 G-Window "after: only answers to a correction, until decide-by"; A11; contract 7.1]', async () => {
    const t = await createTestApp();
    try {
      const s = await longStory(t, { ben: false });
      await ok(correct(t, s.ana, s.c1.revisionId, REASON));
      await moveClockTo(t, 'D2 17:00');
      expect((await t.sqlAdmin('select status from rfqs'))[0].status).toBe('open');
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Correction requested', responsible: 'Cara (C)' });
      expect(await can(s.cara)).toMatchObject({ revise: true });
      const r = await supplierAct(s.cara, 'quote.revise', C_ANSWER);
      expect(r.status, r.body).toBe(200);
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Revised quote under review', gaps: 0 });
      expect(await count(t, 'invitations', `supplier_org_id = $1 and status = 'active'`, [ORG.B])).toBe(1); // Ben never quoted
    } finally { await t.close(); }
  });
});
