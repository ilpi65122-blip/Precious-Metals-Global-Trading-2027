// T6 units and T23 price basis (design review part 5.1 T6, T23; 3.2 lot and quote table; 3.3 G-Currency; 4.3 "Units",
// "Money decimal", "Unknown ≠ zero"; BLUEPRINT ch. 6 units; contract 6.1 values, 6.2 request and quote fields, 6.3 G-Currency,
// 6.5 sample figures; data model "m2 tables"). SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { CASE_1, ORG, LOT, B_R1, B_R2, C_R1, act, buyerAct, supplierAct, publishLot, openCase, ok, m2Snapshot, expectOneDenied, expectDbRefuses, moveClockTo } from './m2-helpers.js';

describe('T6 units: the request (fine grams computed by the server, bad masses and fineness refused)', () => {
  let t: TestApp;
  let ana: Client;
  beforeAll(async () => { t = await createTestApp(); ana = await openCase(t); });
  afterAll(async () => { await t.close(); });

  const save = (over: Record<string, unknown>) => buyerAct(t, ana, 'rfq.save', { ...LOT, invitees: [ORG.B, ORG.C], ...over });

  it('1000.000 g × 999.0 ‰ = 999.000 fine g in the action answer, the API and the database [T6; contract 6.1 server arithmetic]', async () => {
    const r = await ok(save({}));
    expect(r.result.fineG).toBe('999.000');
    expect(r.result.rfqStatus).toBe('draft');
    const rfq = (await ana.get(`/api/cases/${CASE_1}/rfq`)).json().rfq;
    expect([rfq.grossG, rfq.fineness, rfq.fineG]).toEqual(['1000.000', '999.0', '999.000']);
    const [row] = await t.sqlAdmin('select gross_g::text as g, fineness::text as f, fine_g::text as fg from rfqs where case_id = $1', [CASE_1]);
    expect(row).toEqual({ g: '1000.000', f: '999.0', fg: '999.000' });
  });

  it('the request page shows "Fine g 999.000" from the server (data-testid="fine-g") [T6; instruction Task 2; contract 6.7]', async () => {
    const page = await ana.get(`/cases/${CASE_1}`);
    expect(page.status).toBe(200);
    const m = /data-testid="fine-g"[^>]*>([\s\S]*?)<\//.exec(page.body);
    expect(m, 'no data-testid="fine-g" on the case page').not.toBeNull();
    expect(page.body.slice(page.body.indexOf('data-testid="fine-g"'), page.body.indexOf('data-testid="fine-g"') + 300)).toContain('999.000');
  });

  const BAD: Array<[string, Record<string, unknown>]> = [
    ['gross 0', { grossG: '0' }],
    ['gross 0.000', { grossG: '0.000' }],
    ['fineness 0', { fineness: '0' }],
    ['fineness 1000.1', { fineness: '1000.1' }],
    ['gross with 4 decimals', { grossG: '1000.0001' }],
    ['fineness with 2 decimals', { fineness: '999.05' }],
    ['a signed mass', { grossG: '-1000.000' }],
    ['an exponent', { grossG: '1e3' }],
    ['a thousands separator', { grossG: '1,000.000' }],
    ['a JSON number for gross mass', { grossG: 1000 }],
    ['a JSON number for fineness', { fineness: 999 }],
    ['a currency other than SYN', { currency: 'XYZ' }],
  ];
  for (const [name, over] of BAD) {
    it(`rfq.save with ${name} → 422, one denied audit event, nothing written [T6; contract 6.1, 2.2]`, async () => {
      const before = await m2Snapshot(t);
      await expectOneDenied(t, () => save(over), 422, undefined, 'invalid_input');
      const after = await m2Snapshot(t);
      expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    });
    it(`rfq.publish with ${name} → 422, the case stays Draft [T6; contract 6.2 rfq.publish]`, async () => {
      const before = await m2Snapshot(t);
      await expectOneDenied(t, () => buyerAct(t, ana, 'rfq.publish', { ...LOT, invitees: [ORG.B, ORG.C], ...over }), 422, undefined, 'invalid_input');
      const after = await m2Snapshot(t);
      expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
      expect((await ana.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Draft');
    });
  }

  it('fineness exactly 1000.0 is accepted (≤ 1000) and gives fine g = gross g [T6; 4.3 CHECK fineness <= 1000]', async () => {
    const r = await ok(save({ fineness: '1000.0' }));
    expect(r.result.fineG).toBe('1000.000');
    await ok(save({})); // back to the lot
  });

  it('the database CHECK refuses gross 0, fineness 0, fineness 1000.1 and a wrong fine_g, even for the owner [T6; 4.3 Units; data model rfqs]', async () => {
    expect((await t.sqlAdmin('select count(*)::int as n from rfqs where case_id = $1', [CASE_1]))[0].n).toBe(1);
    await expectDbRefuses(t, 'update rfqs set gross_g = 0, fine_g = 0 where case_id = $1', [CASE_1]);
    await expectDbRefuses(t, 'update rfqs set fineness = 0, fine_g = 0 where case_id = $1', [CASE_1]);
    await expectDbRefuses(t, 'update rfqs set fineness = 1000.1, fine_g = round(gross_g * 1000.1 / 1000, 3) where case_id = $1', [CASE_1]);
    await expectDbRefuses(t, 'update rfqs set fine_g = 998.000 where case_id = $1', [CASE_1]);
    const [row] = await t.sqlAdmin('select gross_g::text as g, fineness::text as f, fine_g::text as fg from rfqs where case_id = $1', [CASE_1]);
    expect(row).toEqual({ g: '1000.000', f: '999.0', fg: '999.000' });
  });

  it('no m2 amount, mass or fineness column is a float; the types are those of the design review [T6; 4.3; instruction Working means 5]', async () => {
    const cols = await t.sqlAdmin(`select table_name, column_name, data_type, numeric_precision, numeric_scale from information_schema.columns
      where table_schema = 'public' and table_name in ('rfqs','quote_revisions','quotes','gaps','invitations')`);
    expect(cols.filter((c: any) => ['real', 'double precision'].includes(c.data_type))).toEqual([]);
    const type = (tb: string, col: string) => { const c = cols.find((x: any) => x.table_name === tb && x.column_name === col); return c ? `${c.data_type}(${c.numeric_precision},${c.numeric_scale})` : 'missing'; };
    expect(type('rfqs', 'gross_g')).toBe('numeric(14,3)');
    expect(type('rfqs', 'fineness')).toBe('numeric(5,1)');
    expect(type('rfqs', 'fine_g')).toBe('numeric(14,3)');
    expect(type('quote_revisions', 'unit_price')).toBe('numeric(20,4)');
    expect(type('quote_revisions', 'goods_total')).toBe('numeric(20,2)');
    expect(type('quote_revisions', 'freight')).toBe('numeric(20,2)');
  });
});

describe('T6 units: goods totals of the quote table are exact', () => {
  let t: TestApp;
  let ben: Client; let cara: Client; let ana: Client;
  beforeAll(async () => {
    t = await createTestApp();
    ({ ana } = await publishLot(t));
    ben = await t.as('ben'); cara = await t.as('cara');
  });
  afterAll(async () => { await t.close(); });

  it('B r1: 50.10 × 999.000 = 50049.90 [T6; 3.2 quote table; contract 6.5]', async () => {
    const r = await ok(supplierAct(ben, 'quote.submit', B_R1));
    expect(r.result.goodsTotal).toBe('50049.90');
    expect(r.result.currency).toBe('SYN');
    expect(r.result.revisionNo).toBe(1);
    expect(r.result.gaps).toEqual([]);
  });

  it('B r2: 49.80 × 999.000 = 49750.20 [T6; 3.2; contract 6.5]', async () => {
    const r = await ok(supplierAct(ben, 'quote.revise', B_R2));
    expect(r.result.goodsTotal).toBe('49750.20');
    expect(r.result.revisionNo).toBe(2);
  });

  it('C r1: 49.70 × 999.000 = 49650.30 [T6; 3.2; contract 6.5]', async () => {
    const r = await ok(supplierAct(cara, 'quote.submit', C_R1));
    expect(r.result.goodsTotal).toBe('49650.30');
  });

  it('the buyer reads the same figures as decimal strings; goods + freight only where nothing is blank [T6; contract 6.1, 6.6 revision]', async () => {
    const quotes = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes;
    const b = quotes.find((q: any) => q.supplierOrgId === ORG.B);
    const c = quotes.find((q: any) => q.supplierOrgId === ORG.C);
    const br1 = b.revisions.find((r: any) => r.revisionNo === 1);
    const br2 = b.revisions.find((r: any) => r.revisionNo === 2);
    expect([br1.unitPrice, br1.goodsTotal, br1.freight, br1.goodsPlusFreight]).toEqual(['50.10', '50049.90', '150.00', '50199.90']);
    expect([br2.unitPrice, br2.goodsTotal, br2.freight, br2.goodsPlusFreight]).toEqual(['49.80', '49750.20', '120.00', '49870.20']); // 3.2 "Known totals: B r2 = 49,870.20"
    const cr1 = c.revisions[0];
    expect([cr1.unitPrice, cr1.goodsTotal, cr1.freight, cr1.insurance, cr1.taxStatus, cr1.goodsPlusFreight]).toEqual(['49.70', '49650.30', null, null, null, null]);
    for (const r of [br1, br2, cr1]) for (const k of ['unitPrice', 'goodsTotal']) expect(typeof r[k]).toBe('string');
  });

  it('the database holds the totals as numeric(20,2), and blanks as NULL, never 0 [T6; 4.3 Unknown ≠ zero]', async () => {
    const rows = await t.sqlAdmin(`select o.letter, r.revision_no, r.unit_price::text as up, r.goods_total::text as gt, r.freight::text as fr, r.insurance, r.tax_status
      from quote_revisions r join quotes q on q.id = r.quote_id join organizations o on o.id = q.supplier_org_id order by o.letter, r.revision_no`);
    expect(rows.map((r: any) => [r.letter, r.revision_no, Number(r.up) === Number(r.up) ? r.gt : '', r.fr, r.insurance, r.tax_status])).toEqual([
      ['B', 1, '50049.90', '150.00', 'in freight', 'excluded'],
      ['B', 2, '49750.20', '120.00', 'in freight', 'excluded'],
      ['C', 1, '49650.30', null, null, null],
    ]);
  });

  it('pages group thousands and carry SYN: Ben sees 49,750.20 and Ana sees 49,650.30 [contract 6.1; instruction Working means 7]', async () => {
    const benPage = (await ben.get(`/cases/${CASE_1}`)).body;
    expect(benPage).toContain('49,750.20');
    expect(benPage).toContain('SYN');
    const anaPage = (await ana.get(`/cases/${CASE_1}`)).body;
    expect(anaPage).toContain('49,750.20');
    expect(anaPage).toContain('49,650.30');
    expect(anaPage).toContain('SYNTHETIC DEMO');
  });
});

describe('T6 / T23: quote values (decimal strings only, price basis and currency of the request)', () => {
  let t: TestApp;
  let ben: Client; let cara: Client;
  beforeAll(async () => {
    t = await createTestApp();
    await publishLot(t);
    ben = await t.as('ben'); cara = await t.as('cara');
    await ok(supplierAct(cara, 'quote.submit', C_R1)); // Cara has a quote, so quote.revise can be tested for her
  });
  afterAll(async () => { await t.close(); });

  async function refused(c: Client, action: string, payload: Record<string, unknown>, message?: string) {
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => supplierAct(c, action, payload), 422, message, 'invalid_input');
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
  }

  it('T23 quote.submit with price basis "per gross gram" → 422 "Price basis differs from request", nothing written [T23; 3.3 G-Currency; contract 6.3]', async () => {
    await refused(ben, 'quote.submit', { ...B_R1, priceBasis: 'per gross gram' }, 'Price basis differs from request');
  });

  it('T23 quote.submit in another currency → 422 "Price basis differs from request" [T23; contract 6.1, 6.3]', async () => {
    await refused(ben, 'quote.submit', { ...B_R1, currency: 'XYZ' }, 'Price basis differs from request');
  });

  it('T23 quote.revise with price basis "per gross gram" → 422 "Price basis differs from request", r1 stays current [T23]', async () => {
    await refused(cara, 'quote.revise', { ...C_R1, priceBasis: 'per gross gram' }, 'Price basis differs from request');
  });

  it('T23 quote.revise in another currency → 422 "Price basis differs from request" [T23]', async () => {
    await refused(cara, 'quote.revise', { ...C_R1, currency: 'XYZ' }, 'Price basis differs from request');
  });

  it('T23 G-Currency is checked before the other fields (a bad unit price and a wrong basis → the basis message) [contract 6.3 check order]', async () => {
    await refused(ben, 'quote.submit', { ...B_R1, priceBasis: 'per gross gram', unitPrice: '0' }, 'Price basis differs from request');
  });

  it('T23 at database level: a revision in another currency is refused by the (rfq_id, currency) foreign key [4.3 Money decimal; data model quote_revisions]', async () => {
    const [rev] = await t.sqlAdmin('select * from quote_revisions limit 1');
    expect(rev).toBeDefined();
    const msg = await expectDbRefuses(t, `insert into quote_revisions (id, quote_id, revision_no, rfq_id, currency, price_basis, unit_price, goods_total, valid_until, submitted_at, submitted_by)
      values (gen_random_uuid(), $1, 99, $2, 'XYZ', 'per fine gram', 1, 999.00, $3, now_demo(), $4)`, [rev.quote_id, rev.rfq_id, rev.valid_until, rev.submitted_by]);
    expect(msg).not.toBe('');
    expect((await t.sqlAdmin('select count(*)::int as n from quote_revisions where revision_no = 99'))[0].n).toBe(0);
  });

  const BAD_QUOTE: Array<[string, Record<string, unknown>]> = [
    ['a JSON number for the unit price', { unitPrice: 50.1 }],
    ['a JSON number for freight', { freight: 150 }],
    ['unit price 0', { unitPrice: '0' }],
    ['a unit price with 5 decimals', { unitPrice: '50.10001' }],
    ['freight with 3 decimals', { freight: '150.001' }],
    ['a signed freight', { freight: '-1.00' }],
    ['an unknown insurance value', { insurance: 'maybe' }],
    ['an unknown tax status', { taxStatus: 'zero rated' }],
    ['no valid-until', { validUntil: undefined }],
  ];
  for (const [name, over] of BAD_QUOTE) {
    it(`quote.submit with ${name} → 422, nothing written [T6 "a JSON number instead of a decimal string"; contract 6.1, 6.2 quote fields]`, async () => {
      await refused(ben, 'quote.submit', { ...B_R1, ...over });
    });
  }

  it('a valid-until that is not after the clock → 422 [contract 6.2 "validUntil must be after the clock"]', async () => {
    await moveClockTo(t, 'D0 12:00');
    await refused(ben, 'quote.submit', { ...B_R1, validUntil: 'D0 12:00' });
    await refused(ben, 'quote.submit', { ...B_R1, validUntil: 'D0 10:00' });
  });

  it('freight "0" is a stated zero, not a gap: no gap row for freight, freight reads "0.00" [contract 6.1; BLUEPRINT ch. 6 "unknown is not zero"]', async () => {
    const r = await ok(supplierAct(ben, 'quote.submit', { ...B_R1, freight: '0' }));
    expect(r.result.gaps).toEqual([]);
    const [rev] = await t.sqlAdmin('select freight::text as fr from quote_revisions where id = $1', [r.result.revisionId]);
    expect(rev.fr).toBe('0.00');
    expect((await t.sqlAdmin('select count(*)::int as n from gaps where revision_id = $1', [r.result.revisionId]))[0].n).toBe(0);
  });
});

describe('T6 units: rounding half up to 3 and 2 places', () => {
  it('0.001 g × 500.0 ‰ = 0.0005 → 0.001 fine g; 0.005 × 1.000 fine g = 0.005 → 0.01 [instruction Working means 5; contract 6.1]', async () => {
    const t = await createTestApp();
    try {
      const ana = await openCase(t);
      const half = await ok(act(ana, 'rfq.save', { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, grossG: '0.001', fineness: '500.0', invitees: [] } }));
      expect(half.result.fineG).toBe('0.001');
      const pub = await ok(act(ana, 'rfq.publish', { caseId: CASE_1, expectedVersion: 2, payload: { ...LOT, grossG: '1.000', fineness: '1000.0', invitees: [ORG.B] } }));
      expect(pub.result.fineG).toBe('1.000');
      const ben = await t.as('ben');
      const q = await ok(supplierAct(ben, 'quote.submit', { ...B_R1, unitPrice: '0.005' }));
      expect(q.result.goodsTotal).toBe('0.01');
    } finally { await t.close(); }
  });

  it('a positive unit price whose goods total rounds to 0.00 is answered (200 with "0.00", or a 422), never a 500 [contract 6.1 "unit price > 0", 2.2: the contract names no rule for a zero total]', async () => {
    const t = await createTestApp();
    try {
      await publishLot(t, [ORG.B], { grossG: '1.000', fineness: '1000.0' });
      const ben = await t.as('ben');
      const r = await supplierAct(ben, 'quote.submit', { ...B_R1, unitPrice: '0.0049' });
      expect([200, 422], r.body).toContain(r.status);
      if (r.status === 200) expect(r.json().result.goodsTotal).toBe('0.00');
    } finally { await t.close(); }
  });
});
