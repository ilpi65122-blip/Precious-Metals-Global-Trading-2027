// T10 revision window (design review part 5.1 T10; 3.3 G-Window; 4.2 quote states "r(n) superseded"; 4.3 "Revisions
// immutable", "Revision window", "One quote per invitation"; A11; instruction Task 3–5, Output T10; contract 6.2
// quote.submit / quote.revise / quote.withdraw, 6.3 gates; data model quote_revisions).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { CASE_1, ORG, B_R1, B_R2, C_R1, C_FULL, moveClockTo, publishLot, supplierAct, ok, expectOneOk, expectOneDenied, expectDbRefuses, m2Snapshot } from './m2-helpers.js';

describe('T10 revision window: free revisions until the quote deadline D2 17:00', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client;
  let quoteId = '';
  const revIds: string[] = [];
  beforeAll(async () => { t = await createTestApp(); ({ ana } = await publishLot(t)); ben = await t.as('ben'); cara = await t.as('cara'); });
  afterAll(async () => { await t.close(); });

  const bQuote = async (c: Client) => (await c.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((q: any) => q.supplierOrgId === ORG.B);

  it('quote.revise before a first quote exists → 409, nothing written [contract 6.2 quote.revise "own quote under_review"]', async () => {
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => supplierAct(ben, 'quote.revise', B_R1), 409);
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
  });

  it('r1 at D0 14:00: quote "under_review", revision 1 current, invitation "quoted" with version + 1, case "Quotes under review" [T10; contract 6.2 quote.submit]', async () => {
    await moveClockTo(t, 'D0 14:00');
    const invBefore = (await ben.get(`/api/cases/${CASE_1}`)).json().case.version;
    const caseBefore = (await ana.get(`/api/cases/${CASE_1}`)).json().case.version;
    const r = (await expectOneOk(t, () => supplierAct(ben, 'quote.submit', B_R1), 'quote.submit', 'quote.submitted', 'ben')).json();
    expect(r).toMatchObject({ ok: true, caseId: CASE_1, caseVersion: caseBefore + 1, targetVersion: invBefore + 1 });
    expect(r.result).toMatchObject({ revisionNo: 1, quoteStatus: 'under_review', goodsTotal: '50049.90' });
    quoteId = r.result.quoteId; revIds.push(r.result.revisionId);
    expect((await t.sqlAdmin('select status, version from invitations where supplier_org_id = $1', [ORG.B]))[0]).toEqual({ status: 'quoted', version: invBefore + 1 });
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Quotes under review', responsible: 'Ana (A)', nextAction: 'Compare and decide (comes in m3)' });
  });

  it('a second quote.submit by the same supplier → 409; still one quote for B [4.3 "One quote per invitation"; contract 6.2 "no quote yet"]', async () => {
    await expectOneDenied(t, () => supplierAct(ben, 'quote.submit', B_R1), 409);
    expect((await t.sqlAdmin('select count(*)::int as n from quotes where supplier_org_id = $1', [ORG.B]))[0].n).toBe(1);
  });

  const LATER: Array<[string, Record<string, unknown>, string]> = [
    ['D1 10:00', B_R2, '49750.20'],
    ['D1 15:00', { ...B_R2, unitPrice: '49.75' }, '49700.25'],
    ['D2 09:00', { ...B_R2, unitPrice: '49.60', freight: '100.00' }, '49550.40'],
    ['D2 16:59', { ...B_R2, unitPrice: '49.55', freight: '100.00' }, '49500.45'],
  ];
  LATER.forEach(([at, fields, total], i) => {
    const n = i + 2;
    it(`r${n} at ${at} (before the deadline) is accepted and supersedes r${n - 1}: one audit, one quote.revised outbox event [T10 "any number of revisions; each supersedes the last"]`, async () => {
      await moveClockTo(t, at);
      const invBefore = (await ben.get(`/api/cases/${CASE_1}`)).json().case.version;
      const r = (await expectOneOk(t, () => supplierAct(ben, 'quote.revise', fields), 'quote.revise', 'quote.revised', 'ben')).json();
      expect(r.result).toMatchObject({ quoteId, revisionNo: n, goodsTotal: total, quoteStatus: 'under_review' });
      expect(r.targetVersion).toBe(invBefore + 1);
      revIds.push(r.result.revisionId);
      const q = await bQuote(ben);
      expect(q.currentRevisionNo).toBe(n);
      expect(q.status).toBe('under_review');
      const states = q.revisions.slice().sort((a: any, b: any) => a.revisionNo - b.revisionNo).map((x: any) => x.state);
      expect(states).toEqual([...Array(n - 1).fill('superseded'), 'current']);
      // a free revision keeps the buyer's status (instruction Task 6)
      expect((await ana.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Quotes under review');
    });
  });

  it('every earlier revision is kept unchanged: five rows, r1 still 50.10 / 150.00 / 50049.90 [T10; 4.2 "every revision row immutable"]', async () => {
    const rows = await t.sqlAdmin('select id, revision_no, unit_price::text as up, freight::text as fr, goods_total::text as gt from quote_revisions where quote_id = $1 order by revision_no', [quoteId]);
    expect(rows.map((r: any) => r.id)).toEqual(revIds);
    expect(rows.map((r: any) => r.revision_no)).toEqual([1, 2, 3, 4, 5]);
    expect([Number(rows[0].up), rows[0].fr, rows[0].gt]).toEqual([50.1, '150.00', '50049.90']);
    expect((await t.sqlAdmin('select current_revision_no, status from quotes where id = $1', [quoteId]))[0]).toEqual({ current_revision_no: 5, status: 'under_review' });
  });

  it('Ben\'s own history shows "r1 D0 14:00 (50.10, freight 150.00) → superseded" and the buyer sees the same revisions [instruction Design "Supplier quote"; Task 4, 6]', async () => {
    const page = (await ben.get(`/cases/${CASE_1}`)).body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(page).toMatch(/r1\s+D0 14:00\s+\(50\.10, freight 150\.00\)\s+→\s+superseded/);
    expect(page).toContain('Submit revision 6 as Quillstone Refining (B)');
    const anaView = await bQuote(ana);
    expect(anaView.revisions.length).toBe(5);
    const anaPage = (await ana.get(`/cases/${CASE_1}`)).body;
    expect(anaPage).toContain('superseded');
  });

  it('UPDATE of a revision is refused by the database, for every column tried [T10 "revisions are immutable"; 4.3 trigger]', async () => {
    await expectDbRefuses(t, 'update quote_revisions set unit_price = 1 where id = $1', [revIds[0]]);
    await expectDbRefuses(t, 'update quote_revisions set freight = null where id = $1', [revIds[4]]);
    await expectDbRefuses(t, `update quote_revisions set valid_until = valid_until + interval '1 day' where quote_id = $1`, [quoteId]);
    const [r] = await t.sqlAdmin('select unit_price::text as up, freight::text as fr from quote_revisions where id = $1', [revIds[0]]);
    expect([Number(r.up), r.fr]).toEqual([50.1, '150.00']);
  });

  it('DELETE of a revision is refused by the database [T10; 4.3 trigger]', async () => {
    await expectDbRefuses(t, 'delete from quote_revisions where id = $1', [revIds[0]]);
    await expectDbRefuses(t, 'delete from quote_revisions where quote_id = $1', [quoteId]);
    expect((await t.sqlAdmin('select count(*)::int as n from quote_revisions where quote_id = $1', [quoteId]))[0].n).toBe(5);
  });

  it('a second row with the same revision number is refused by the database [4.3 UNIQUE (quote_id, revision_no)]', async () => {
    const [rev] = await t.sqlAdmin('select * from quote_revisions where id = $1', [revIds[4]]);
    await expectDbRefuses(t, `insert into quote_revisions (id, quote_id, revision_no, rfq_id, currency, price_basis, unit_price, goods_total, valid_until, submitted_at, submitted_by)
      values (gen_random_uuid(), $1, 5, $2, 'SYN', 'per fine gram', 49.00, 48951.00, $3, now_demo(), $4)`, [rev.quote_id, rev.rfq_id, rev.valid_until, rev.submitted_by]);
  });

  it('at D2 17:00 (the deadline itself) a free revision → 409 "Quote deadline passed": one denied audit event, no outbox, no row, versions unchanged [T10 "after it, refused"; contract 6.3 "at or after"]', async () => {
    await moveClockTo(t, 'D2 17:00');
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => supplierAct(ben, 'quote.revise', { ...B_R2, unitPrice: '49.50' }), 409, 'Quote deadline passed', 'invalid_state');
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
  });

  it('after the deadline a first quote by Cara → 409 "Quote deadline passed", no quote row [T10; 3.3 G-Window]', async () => {
    await expectOneDenied(t, () => supplierAct(cara, 'quote.submit', C_FULL), 409, 'Quote deadline passed', 'invalid_state');
    expect((await t.sqlAdmin('select count(*)::int as n from quotes where supplier_org_id = $1', [ORG.C]))[0].n).toBe(0);
    expect((await cara.get(`/api/cases/${CASE_1}`)).json().can).toEqual({ submit: false, revise: false, withdraw: false });
  });

  it('a later attempt (D3 09:00) is refused the same way [T10]', async () => {
    await moveClockTo(t, 'D3 09:00');
    await expectOneDenied(t, () => supplierAct(ben, 'quote.revise', { ...B_R2, unitPrice: '49.50' }), 409, 'Quote deadline passed', 'invalid_state');
  });

  it('the database trigger also refuses a revision row inserted after the deadline (second layer) [4.3 "Revision window" insert trigger]', async () => {
    const [rev] = await t.sqlAdmin('select * from quote_revisions where id = $1', [revIds[4]]);
    await expectDbRefuses(t, `insert into quote_revisions (id, quote_id, revision_no, rfq_id, currency, price_basis, unit_price, goods_total, freight, insurance, tax_status, valid_until, submitted_at, submitted_by)
      values (gen_random_uuid(), $1, 6, $2, 'SYN', 'per fine gram', 49.50, 49450.50, 100.00, 'in freight', 'excluded', $3, now_demo(), $4)`, [rev.quote_id, rev.rfq_id, rev.valid_until, rev.submitted_by]);
    expect((await t.sqlAdmin('select count(*)::int as n from quote_revisions where quote_id = $1', [quoteId]))[0].n).toBe(5);
  });

  it('Ben may still withdraw after the deadline while the quote is valid; then the request has no live quote [contract 6.2 quote.withdraw "under_review and still valid"]', async () => {
    const r = (await expectOneOk(t, () => supplierAct(ben, 'quote.withdraw', { reason: 'synthetic' }), 'quote.withdraw', 'quote.withdrawn', 'ben')).json();
    expect(r.result).toMatchObject({ quoteId, quoteStatus: 'withdrawn' });
    expect((await t.sqlAdmin('select status from quotes where id = $1', [quoteId]))[0].status).toBe('withdrawn');
    expect((await t.sqlAdmin('select count(*)::int as n from quote_revisions where quote_id = $1', [quoteId]))[0].n).toBe(5);
  });
});

describe('T10 withdraw: final, and the case is recomputed', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client;
  beforeAll(async () => { t = await createTestApp(); ({ ana } = await publishLot(t)); ben = await t.as('ben'); cara = await t.as('cara'); });
  afterAll(async () => { await t.close(); });

  it('withdraw before any quote → 409 [contract 6.2 quote.withdraw "own quote under_review"]', async () => {
    await expectOneDenied(t, () => supplierAct(cara, 'quote.withdraw', {}), 409);
  });

  it('Cara quotes (3 blanks), then withdraws: quote "withdrawn", case back to "Request issued" with gaps 0, revisions kept [4.4 "Request issued if no quote is left before the deadline"; contract 6.2]', async () => {
    await ok(supplierAct(cara, 'quote.submit', C_R1));
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Quotes under review', gaps: 3 });
    await expectOneOk(t, () => supplierAct(cara, 'quote.withdraw', { reason: 'synthetic' }), 'quote.withdraw', 'quote.withdrawn', 'cara');
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Request issued', responsible: 'Invited suppliers', nextAction: 'Submit your quote', gaps: 0 });
    const c = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((q: any) => q.supplierOrgId === ORG.C);
    expect(c.status).toBe('withdrawn');
    expect(c.revisions.length).toBe(1);
  });

  it('a withdrawn quote is final: revise → 409 "Withdrawn by the supplier"; a new submit → 409; withdraw again → 409 [3.3 exact text; contract 6.3]', async () => {
    await expectOneDenied(t, () => supplierAct(cara, 'quote.revise', C_FULL), 409, 'Withdrawn by the supplier', 'invalid_state');
    await expectOneDenied(t, () => supplierAct(cara, 'quote.withdraw', {}), 409, 'Withdrawn by the supplier', 'invalid_state');
    const r = await supplierAct(cara, 'quote.submit', C_FULL);
    expect(r.status).toBe(409);
    expect((await t.sqlAdmin('select count(*)::int as n from quotes where supplier_org_id = $1', [ORG.C]))[0].n).toBe(1);
    const v = (await cara.get(`/api/cases/${CASE_1}`)).json();
    expect(v.case).toMatchObject({ status: 'Quote withdrawn', nextAction: 'none', gaps: 0 });
    expect(v.can).toEqual({ submit: false, revise: false, withdraw: false });
  });

  it('with Ben live, Cara\'s withdrawal would not matter: Ben quotes and the case is "Quotes under review" again [contract 6.2 "≥ 1 live quote"]', async () => {
    await ok(supplierAct(ben, 'quote.submit', B_R1));
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Quotes under review', gaps: 0 });
  });

  it('a withdraw reason over 500 characters → 422 [contract 6.2 quote.withdraw payload]', async () => {
    await expectOneDenied(t, () => supplierAct(ben, 'quote.withdraw', { reason: 'x'.repeat(501) }), 422, undefined, 'invalid_input');
    expect((await t.sqlAdmin('select status from quotes where supplier_org_id = $1', [ORG.B]))[0].status).toBe('under_review');
  });
});
