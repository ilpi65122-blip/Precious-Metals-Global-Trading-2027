// T7 gap: no all-in total and no ranking (design review part 5.1 T7; 3.3 G-Completeness; 3.4 sketch "Step 3: compare,
// with the gap"; 4.3 "Unknown ≠ zero"; BLUEPRINT ch. 6; m3 job file Task 1 and 6, Output T7; contract 6.1, 7.3
// `column`, `knownTotal`). SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { CASE_1, C_R1, C_FULL, B_R1, ok, playStory, publishLot, supplierAct } from './m2-helpers.js';
import { REASON, RANK_WORDS, noDisclaimer, text, ribbonOf, comparison, col, snap, correct, walk } from './m3-helpers.js';

describe('T7 the comparison of B r2 (complete) and C r1 (three blanks)', () => {
  let t: TestApp; let ana: Client; let s: Awaited<ReturnType<typeof playStory>>; let cmp: any; let page = '';
  beforeAll(async () => {
    t = await createTestApp(); s = await playStory(t); ana = s.ana;
    cmp = await comparison(ana); page = (await ana.get(`/cases/${CASE_1}`)).body;
  });
  afterAll(async () => { await t.close(); });

  it('one column per supplier, in supplier-letter order B then C, each on its current revision [contract 7.3 `column`; job file Task 1]', () => {
    expect(cmp.columns.map((c: any) => [c.letter, c.revision.revisionNo, c.revision.id])).toEqual([['B', 2, s.b2.revisionId], ['C', 1, s.c1.revisionId]]);
    expect(cmp.columns.map((c: any) => c.quoteId)).toEqual([s.b2.quoteId, s.c1.quoteId]);
    expect(cmp.reviewed).toBeNull();
  });

  it('a column has exactly the fields of the contract: no ranking, score or position field [contract 7.3 "There is no ranking field"]', () => {
    for (const c of cmp.columns) {
      expect(Object.keys(c).sort()).toEqual(['blocked', 'canReturn', 'history', 'letter', 'openGaps', 'quoteId', 'revision', 'selectable', 'status', 'supplier', 'validLeft', 'knownTotal', 'canOpen', 'gaps'].sort()); // m4 adds canOpen and gaps (contract 8.4)
    }
    expect(Object.keys(cmp).sort()).toEqual(['columns', 'discussion', 'reviewed']); // m4 adds discussion
  });

  it('the complete quote (B r2) has an exact known total: goods 49750.20 + freight 120.00 = "49870.20", as a decimal string [contract 7.3 `knownTotal`; 6.1 decimals are strings]', () => {
    const b = col(cmp, 'B');
    expect([b.revision.goodsTotal, b.revision.freight, b.knownTotal]).toEqual(['49750.20', '120.00', '49870.20']);
    expect(typeof b.knownTotal).toBe('string');
    expect(b.openGaps).toEqual([]);
    expect([b.selectable, b.blocked]).toEqual(['yes', false]);
  });

  it('the quote with blanks (C r1) has no known total: `knownTotal: null`, never its goods total and never a number [T7 "no all-in total"; contract 7.3]', () => {
    const c = col(cmp, 'C');
    expect(c.knownTotal).toBeNull();
    expect(c.revision.goodsTotal).toBe('49650.30');
    expect(c.revision.goodsPlusFreight).toBeNull();
    expect([...c.openGaps].sort()).toEqual(['freight', 'insurance', 'tax']);
    expect([c.selectable, c.blocked]).toEqual(['yes, with 3 gaps to acknowledge', false]);
  });

  it('the blanks are null, never zero and never an empty string [4.3 "Unknown ≠ zero"; contract 6.1 "Never zero"]', () => {
    const r = col(cmp, 'C').revision;
    expect([r.freight, r.insurance, r.taxStatus]).toEqual([null, null, null]);
    const { numbers } = walk(col(cmp, 'C'));
    expect(numbers.filter((n) => n === 0)).toEqual([]); // no 0 stands in for a blank anywhere in the column
  });

  it('no amount in the comparison is a JSON number [contract 6.1 "Decimals are JSON strings"]', () => {
    for (const c of cmp.columns) for (const k of ['unitPrice', 'goodsTotal', 'freight', 'goodsPlusFreight']) expect(typeof c.revision[k]).not.toBe('number');
    for (const c of cmp.columns) expect(typeof c.knownTotal).not.toBe('number');
  });

  it('the comparison API holds no ranking, "best", "cheapest", "lowest" or "recommended", as a key or as a text [T7 "no ranking"; BLUEPRINT ch. 6]', () => {
    const { keys, strings } = walk(cmp);
    expect(keys.filter((k) => /rank|best|cheap|lowest|recommend|winner|score|position|sort/i.test(k))).toEqual([]);
    expect(strings.filter((v) => RANK_WORDS.test(v) || /\brank/i.test(v))).toEqual([]);
  });

  it('history: B says "r1 superseded", C (one revision) has none [contract 7.3 `history`]', () => {
    expect(col(cmp, 'B').history).toEqual(['r1 superseded']);
    expect(col(cmp, 'C').history).toEqual([]);
  });

  it('page: a "Comparison" section with one column per supplier (compare-B, compare-C) [contract 7.3 Pages; 3.4 sketch]', () => {
    expect(page).toContain('data-testid="compare-B"');
    expect(page).toContain('data-testid="compare-C"');
    expect(page.indexOf('data-testid="compare-B"')).toBeLessThan(page.indexOf('data-testid="compare-C"'));
    const tx = text(page);
    expect(tx).toContain('Comparison');
    for (const row of ['Price basis', 'Unit price', 'Goods total', 'Freight', 'Insurance', 'Tax status', 'Known total', 'Valid until', 'Selectable', 'History']) expect(tx, row).toContain(row);
  });

  it('page: Velmora\'s blanks read "GAP · not stated" (three times) and its known total "cannot total (3 gaps)" [job file Task 1; 3.4 sketch]', () => {
    const tx = text(page);
    expect(tx.split('GAP · not stated').length - 1).toBeGreaterThanOrEqual(3);
    expect(tx).toContain('cannot total (3 gaps)');
    expect(tx).toContain('yes, with 3 gaps to acknowledge');
  });

  it('page: Quillstone\'s known total reads 49,870.20 SYN [job file Task 1]', () => {
    expect(text(page)).toMatch(/49,870\.20\s*SYN/);
  });

  it('page: no blank is shown as zero ("0 SYN", "0.00 SYN") and C has no all-in figure [T7 "never zero"; 4.3 "Unknown ≠ zero"]', () => {
    const tx = text(page);
    expect(tx).not.toMatch(/(^|[^\d.,])0(\.0+)?\s*SYN/);
    // an all-in figure for C could only be goods + 0 or goods + something: C's goods total must not be labelled a known total
    expect(tx).not.toMatch(/Known total[^|]{0,200}49,650\.30/);
  });

  it('page: no ranking, "best", "cheapest", "lowest" or "recommended" anywhere on the buyer\'s case page [T7; BLUEPRINT ch. 6]', () => {
    const tx = noDisclaimer(text(page));
    expect(tx).not.toMatch(RANK_WORDS);
    expect(tx).not.toMatch(/\brank/i);
  });

  it('the ribbon reads "Quotes under review · Ana (A) · Compare and decide" with gaps 3 [contract 7 "Texts changed by m3"; 3.4 sketch]', () => {
    const rb = ribbonOf(page);
    expect(rb).toContain('Quotes under review · Ana (A) · Compare and decide ·');
    expect(rb).not.toContain('comes in m3');
    expect(rb).toContain('gaps 3');
  });

  it('a saved snapshot keeps the same figures: decimal strings, `knownTotal` null for the quote with a blank [data model `comparison_snapshots.figures`]', async () => {
    const r = (await ok(snap(t, ana))).result;
    const sn = (await ana.get(`/api/snapshots/${r.snapshotId}`)).json().snapshot;
    const totals: unknown[] = [];
    const find = (v: any) => { if (Array.isArray(v)) v.forEach(find); else if (v && typeof v === 'object') { if ('knownTotal' in v) totals.push(v.knownTotal); Object.values(v).forEach(find); } };
    find(sn.figures);
    expect([...totals].sort()).toEqual(['49870.20', null].sort());
    expect(walk(sn.figures).numbers.filter((n) => !Number.isInteger(n) || n === 0 || n > 1000)).toEqual([]); // no amount as a JSON number, no zero
    const [row] = await t.sqlAdmin('select figures::text as f from comparison_snapshots');
    expect(row.f).toContain('49870.20');
    expect(row.f).not.toMatch(/"knownTotal":\s*"?49650/);
  });
});

describe('T7 the order of the columns never follows the price', () => {
  it('Cara quotes first and lower (complete, known total 49790.30 < B 50199.90): the columns are still B then C [contract 7.3 "in supplier-letter order"; T7 "no ranking"]', async () => {
    const t = await createTestApp();
    try {
      const { ana } = await publishLot(t);
      await ok(supplierAct(await t.as('cara'), 'quote.submit', C_FULL));
      await ok(supplierAct(await t.as('ben'), 'quote.submit', B_R1));
      const cmp = await comparison(ana);
      expect(cmp.columns.map((c: any) => [c.letter, c.knownTotal])).toEqual([['B', '50199.90'], ['C', '49790.30']]);
      const page = (await ana.get(`/cases/${CASE_1}`)).body;
      expect(page.indexOf('data-testid="compare-B"')).toBeLessThan(page.indexOf('data-testid="compare-C"'));
      expect(noDisclaimer(text(page))).not.toMatch(RANK_WORDS);
    } finally { await t.close(); }
  });

  it('Ben is the lower one (B r2 49870.20 < C 49890.30): the columns are B then C as well [contract 7.3]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t, { cara: false });
      await ok(supplierAct(s.cara, 'quote.submit', { ...C_FULL, freight: '240.00' }));
      const cmp = await comparison(s.ana);
      expect(cmp.columns.map((c: any) => [c.letter, c.knownTotal])).toEqual([['B', '49870.20'], ['C', '49890.30']]);
    } finally { await t.close(); }
  });
});

describe('T7 one blank is enough: no known total until every term is stated', () => {
  let t: TestApp; let ana: Client; let cara: Client;
  beforeAll(async () => { t = await createTestApp(); ({ ana } = await publishLot(t)); cara = await t.as('cara'); await ok(supplierAct(cara, 'quote.submit', C_R1)); });
  afterAll(async () => { await t.close(); });

  const ONE_BLANK: Array<[string, Record<string, unknown>, string | null]> = [
    ['freight', { ...C_FULL, freight: undefined }, null],
    ['insurance', { ...C_FULL, insurance: '' }, null],
    ['tax', { ...C_FULL, taxStatus: null }, null],
  ];
  for (const [field, quote] of ONE_BLANK) {
    it(`only ${field} blank → \`knownTotal: null\`, one open gap "${field}", selectable "yes, with 1 gap…" [contract 7.3 "null when freight, insurance or tax is blank"]`, async () => {
      await ok(supplierAct(cara, 'quote.revise', quote));
      const c = col(await comparison(ana), 'C');
      expect(c.knownTotal).toBeNull();
      expect(c.openGaps).toEqual([field]);
      expect(c.selectable).toMatch(/^yes, with 1 gap/);
      expect(text((await ana.get(`/cases/${CASE_1}`)).body)).toMatch(/cannot total \(1 gap\)/);
    });
  }

  it('a stated freight of "0" is not a gap: the known total is the goods total "49650.30" [contract 6.1 "\\"0\\" is a stated zero, not a gap"]', async () => {
    await ok(supplierAct(cara, 'quote.revise', { ...C_FULL, freight: '0' }));
    const c = col(await comparison(ana), 'C');
    expect([c.knownTotal, c.openGaps, c.selectable]).toEqual(['49650.30', [], 'yes']);
  });
});

describe('T7 after the correction: C r2 is complete', () => {
  it('C r2 (freight 140.00) has the exact known total "49790.30"; the page shows 49,790.30 SYN, no "cannot total", gaps 0 [job file Task 6; contract 7.3]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await ok(correct(t, s.ana, s.c1.revisionId, REASON));
      const r2 = (await ok(supplierAct(s.cara, 'quote.revise', C_FULL))).result;
      expect(r2.goodsTotal).toBe('49650.30');
      const c = col(await comparison(s.ana), 'C');
      expect([c.revision.revisionNo, c.revision.goodsTotal, c.revision.freight, c.knownTotal, c.openGaps, c.selectable]).toEqual([2, '49650.30', '140.00', '49790.30', [], 'yes']);
      expect(c.history).toEqual(['r1 returned for correction']);
      const page = (await s.ana.get(`/cases/${CASE_1}`)).body;
      const tx = text(page);
      expect(tx).toMatch(/49,790\.30\s*SYN/);
      expect(tx).toMatch(/49,870\.20\s*SYN/);
      expect(tx).not.toContain('cannot total');
      expect(tx).toContain('r1 returned for correction');
      expect(ribbonOf(page)).toContain('gaps 0');
      expect(noDisclaimer(tx)).not.toMatch(RANK_WORDS); // C is now lower than B: still no "lowest"
    } finally { await t.close(); }
  });
});
