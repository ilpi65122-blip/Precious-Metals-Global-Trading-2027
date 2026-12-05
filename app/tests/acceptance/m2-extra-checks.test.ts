// m2 extra checks (instruction Output "Also: stale version → 409; idempotent publish and submit; each blank writes
// exactly one gap row and a later revision that fills it closes it; the gap count in the ribbon and the control tower
// is right"; "Working means" 2, 4 (G-Completeness), 6 (one audit + one outbox per success, one denied audit per
// refusal, the sample-story loader); design review 3.3 G-Completeness, 4.2 gap states, 4.3 "Unknown ≠ zero",
// "Idempotency", "Optimistic control"; contract 2.3, 6.1, 6.2, 6.6, 6.7). SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { ALL_PERSONAS, expectError, clockRow } from './helpers.js';
import { CASE_1, ORG, LOT, B_R1, B_R2, C_R1, C_FULL, act, ok, openCase, publishLot, playStory, supplierAct, buyerAct, caseVersion, moveClockTo, m2Snapshot, auditCounts, expectOneOk, expectOneDenied, expectDbRefuses } from './m2-helpers.js';

const ribbonOf = (html: string) => { const at = html.indexOf('data-testid="ribbon"'); return html.slice(at, at + 1500).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); };
const blockOf = (html: string, letter: string) => { const at = html.indexOf(`data-testid="quote-block-${letter}"`); if (at < 0) return ''; const next = html.indexOf('data-testid="quote-block-', at + 10); return html.slice(at, next > at ? next : undefined); };

describe('Extra: stale version → 409, and what the version is', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client;
  beforeAll(async () => { t = await createTestApp(); ana = await openCase(t); });
  afterAll(async () => { await t.close(); });

  async function stale(c: Client, action: string, expectedVersion: unknown, payload: Record<string, unknown>, status = 409, code = 'stale_version') {
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => act(c, action, { caseId: CASE_1, expectedVersion, payload }), status, undefined, code);
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
  }

  it('rfq.save with a stale case version → 409 stale_version, nothing written [4.3 "Optimistic control"; contract 2.2]', async () => {
    await stale(ana, 'rfq.save', 99, { ...LOT, invitees: [] });
  });

  it('rfq.save and rfq.publish without expectedVersion → 422 [contract 2.2 "missing expectedVersion where required"]', async () => {
    await stale(ana, 'rfq.save', undefined, { ...LOT, invitees: [] }, 422, 'invalid_input');
    await stale(ana, 'rfq.publish', undefined, { ...LOT, invitees: [ORG.B] }, 422, 'invalid_input');
  });

  it('rfq.publish with the version from before a save → 409 stale_version; with the current one → 200 [contract 6.2 "cases.version"]', async () => {
    await ok(act(ana, 'rfq.save', { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, invitees: [ORG.B, ORG.C] } }));
    await stale(ana, 'rfq.publish', 1, { ...LOT, invitees: [ORG.B, ORG.C] });
    await ok(act(ana, 'rfq.publish', { caseId: CASE_1, expectedVersion: 2, payload: { ...LOT, invitees: [ORG.B, ORG.C] } }));
    expect(await caseVersion(t)).toBe(3);
  });

  it('invitation.add, invitation.revoke and rfq.cancel with a stale case version → 409 stale_version [contract 6.2]', async () => {
    const [inv] = await t.sqlAdmin('select id from invitations where supplier_org_id = $1', [ORG.C]);
    await stale(ana, 'invitation.add', 2, { supplierOrgId: ORG.D });
    await stale(ana, 'invitation.revoke', 2, { invitationId: inv.id, reason: 'synthetic' });
    await stale(ana, 'rfq.cancel', 2, { reason: 'synthetic' });
  });

  it('a stale version on a case you cannot see is 404, not 409 (Dev, Bo) [contract 2 check order]', async () => {
    for (const p of ['dev', 'bo'] as const) expectError(await act(await t.as(p), 'quote.submit', { caseId: CASE_1, expectedVersion: 99, payload: B_R1 }), 404, 'not_found');
  });

  it('quote.submit is checked against the supplier\'s own invitation version (1), not the case version (3): the case version → 409, the invitation version → 200 [contract 6.2 "the invitation\'s version"]', async () => {
    ben = await t.as('ben'); cara = await t.as('cara');
    expect((await ben.get(`/api/cases/${CASE_1}`)).json().case.version).toBe(1);
    await stale(ben, 'quote.submit', 3, B_R1);
    await ok(act(ben, 'quote.submit', { caseId: CASE_1, expectedVersion: 1, payload: B_R1 }));
  });

  it('Ben\'s quote does not move Cara\'s version: she still submits with version 1, although the case version moved [contract 6.2; instruction Working means 3: a supplier learns nothing of another through the version]', async () => {
    expect((await cara.get(`/api/cases/${CASE_1}`)).json().case.version).toBe(1);
    await ok(act(cara, 'quote.submit', { caseId: CASE_1, expectedVersion: 1, payload: C_R1 }));
    expect((await ben.get(`/api/cases/${CASE_1}`)).json().case.version).toBe(2);
  });

  it('quote.revise and quote.withdraw with the version from before the submit → 409 stale_version; r1 stays current [contract 6.2]', async () => {
    await stale(ben, 'quote.revise', 1, B_R2);
    await stale(ben, 'quote.withdraw', 1, {});
    await stale(ben, 'quote.revise', undefined, B_R2, 422, 'invalid_input');
    expect((await t.sqlAdmin('select current_revision_no, status from quotes where supplier_org_id = $1', [ORG.B]))[0]).toEqual({ current_revision_no: 1, status: 'under_review' });
  });
});

describe('Extra: idempotent publish and submit (same key twice → one set of rows, one audit, one outbox)', () => {
  let t: TestApp; let ana: Client; let ben: Client;
  beforeAll(async () => { t = await createTestApp(); ana = await openCase(t); ben = await t.as('ben'); });
  afterAll(async () => { await t.close(); });

  it('rfq.publish twice with the same key and payload: the same answer, one request, two invitations, two supplier assignments, one audit event, one outbox event [contract 2.3; 4.3 "Idempotency"]', async () => {
    const body = { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, invitees: [ORG.B, ORG.C] }, idempotencyKey: 'publish-synthetic-1' };
    const before = await auditCounts(t);
    const first = await act(ana, 'rfq.publish', body);
    expect(first.status, first.body).toBe(200);
    const mid = await m2Snapshot(t);
    const second = await act(ana, 'rfq.publish', body);
    expect(second.status).toBe(200);
    expect(second.json()).toEqual(first.json());
    expect(await m2Snapshot(t)).toEqual(mid);
    const after = await auditCounts(t);
    expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 1, denied: 0, outbox: 1 });
    expect([mid.rfqs, mid.invitations]).toEqual([1, 2]);
    expect(await caseVersion(t)).toBe(2);
  });

  it('rfq.publish with the same key and a different payload → 409 idempotency_conflict, one denied audit event, nothing changed [contract 2.3]', async () => {
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => act(ana, 'rfq.publish', { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, invitees: [ORG.B] }, idempotencyKey: 'publish-synthetic-1' }), 409, undefined, 'idempotency_conflict');
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
  });

  it('quote.submit twice with the same key and payload: the same answer, one quote, one revision, one audit event, one outbox event [contract 2.3; instruction Output]', async () => {
    const body = { caseId: CASE_1, expectedVersion: 1, payload: B_R1, idempotencyKey: 'submit-synthetic-1' };
    const before = await auditCounts(t);
    const first = await act(ben, 'quote.submit', body);
    expect(first.status, first.body).toBe(200);
    const mid = await m2Snapshot(t);
    const second = await act(ben, 'quote.submit', body);
    expect(second.status).toBe(200);
    expect(second.json()).toEqual(first.json());
    expect(await m2Snapshot(t)).toEqual(mid);
    const after = await auditCounts(t);
    expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 1, denied: 0, outbox: 1 });
    expect([mid.quotes, mid.quote_revisions]).toEqual([1, 1]);
  });

  it('quote.submit with the same key and a different price → 409 idempotency_conflict; the stored quote keeps 50.10 [contract 2.3]', async () => {
    await expectOneDenied(t, () => act(ben, 'quote.submit', { caseId: CASE_1, expectedVersion: 1, payload: { ...B_R1, unitPrice: '1.00' }, idempotencyKey: 'submit-synthetic-1' }), 409, undefined, 'idempotency_conflict');
    const q = (await ben.get(`/api/cases/${CASE_1}/quotes`)).json().quotes[0];
    expect(q.revisions.map((r: any) => r.unitPrice)).toEqual(['50.10']);
  });

  it('quote.revise twice with the same key: one new revision (r2), not two [contract 2.3]', async () => {
    const body = { caseId: CASE_1, expectedVersion: 2, payload: B_R2, idempotencyKey: 'revise-synthetic-1' };
    const first = await act(ben, 'quote.revise', body);
    expect(first.status, first.body).toBe(200);
    const second = await act(ben, 'quote.revise', body);
    expect(second.json()).toEqual(first.json());
    expect((await t.sqlAdmin('select count(*)::int as n from quote_revisions'))[0].n).toBe(2);
  });

  it('the key is scoped to the actor: Cara using Ben\'s key gets her own quote, not his stored answer [contract 2.3 "Scope: (actor, action, key)"]', async () => {
    const cara = await t.as('cara');
    const r = await act(cara, 'quote.submit', { caseId: CASE_1, expectedVersion: 1, payload: C_R1, idempotencyKey: 'submit-synthetic-1' });
    expect(r.status, r.body).toBe(200);
    expect(r.json().result.goodsTotal).toBe('49650.30');
    expect(r.body).not.toContain('50049.90');
  });
});

describe('Extra: gaps (each blank = exactly one gap row; a later revision that fills it closes it; the counts are right)', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client; let priya: Client;
  let r1 = ''; let r2 = ''; let r3 = '';
  beforeAll(async () => { t = await createTestApp(); ({ ana } = await publishLot(t)); ben = await t.as('ben'); cara = await t.as('cara'); priya = await t.as('priya'); });
  afterAll(async () => { await t.close(); });

  const gapRows = (rev: string) => t.sqlAdmin('select field, status from gaps where revision_id = $1 order by field', [rev]);
  const counts = async () => ({
    buyerApi: (await ana.get(`/api/cases/${CASE_1}`)).json().case.gaps,
    buyerList: (await ana.get('/api/cases')).json().cases[0].gaps,
    ribbon: /gaps (\d+)/.exec(ribbonOf((await ana.get(`/cases/${CASE_1}`)).body))?.[1],
    towerApi: (await priya.get('/api/tower/cases')).json().cases[0].gaps,
    towerDb: (await t.sqlOperator('select open_gaps from case_metadata'))[0].open_gaps,
    caseRow: (await t.sqlAdmin('select open_gaps from cases'))[0].open_gaps,
  });
  const all = (n: number) => ({ buyerApi: n, buyerList: n, ribbon: String(n), towerApi: n, towerDb: n, caseRow: n });

  it('no quote yet: gaps 0 everywhere [contract 6.2 status table]', async () => { expect(await counts()).toEqual(all(0)); });

  it('Cara r1 with freight null, insurance "" and tax left out: three gap rows, one per blank, all open; the answer lists them [G-Completeness; contract 6.1 "Blank = null, \"\" or the field left out"]', async () => {
    const r = await ok(supplierAct(cara, 'quote.submit', { ...C_R1, freight: null, insurance: '' }));
    r1 = r.result.revisionId;
    expect(r.result.gaps).toEqual(['freight', 'insurance', 'tax']);
    expect(await gapRows(r1)).toEqual([{ field: 'freight', status: 'open' }, { field: 'insurance', status: 'open' }, { field: 'tax', status: 'open' }]);
    expect((await t.sqlAdmin('select count(*)::int as n from gaps'))[0].n).toBe(3);
    const [rev] = await t.sqlAdmin('select freight, insurance, tax_status from quote_revisions where id = $1', [r1]);
    expect(rev).toEqual({ freight: null, insurance: null, tax_status: null });
  });

  it('the gap count is 3 on the buyer\'s API, list and ribbon, on the control tower and in the operator view; Cara sees 3 on her own view [instruction Output "the gap count … is right"]', async () => {
    expect(await counts()).toEqual(all(3));
    expect((await cara.get(`/api/cases/${CASE_1}`)).json().case.gaps).toBe(3);
    expect((await priya.get('/tower')).body).toContain(CASE_1);
  });

  it('Ana\'s ribbon reads "Quotes under review · Ana (A) · Compare and decide (comes in m3) · D2 17:00 · v[n] · gaps 3" [instruction Task 6]', async () => {
    const v = await caseVersion(t);
    expect(ribbonOf((await ana.get(`/cases/${CASE_1}`)).body)).toContain(`PMGT-2027-001 · Quotes under review · Ana (A) · Compare and decide (comes in m3) · D2 17:00 · v${v} · gaps 3`);
  });

  it('Ana\'s page shows each blank as "GAP · not stated" (three times in C\'s block), "3 gaps: freight, insurance, tax", never as zero, and no total for Cara [instruction Task 6; Design "Buyer\'s quotes panel"; BLUEPRINT ch. 6]', async () => {
    const block = blockOf((await ana.get(`/cases/${CASE_1}`)).body, 'C');
    expect(block).not.toBe('');
    expect(block.split('GAP · not stated').length - 1).toBe(3);
    const text = block.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('3 gaps: freight, insurance, tax');
    expect(text).toContain('49,650.30');
    expect(text).not.toMatch(/Freight\s+0(\.00)?\b/);
    const q = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((x: any) => x.supplierOrgId === ORG.C);
    expect(q.openGaps.slice().sort()).toEqual(['freight', 'insurance', 'tax']);
    expect(q.revisions[0].goodsPlusFreight).toBeNull();
    expect([q.revisions[0].freight, q.revisions[0].insurance, q.revisions[0].taxStatus]).toEqual([null, null, null]);
  });

  it('Cara is told each blank "will show as a GAP to the buyer", and her ribbon reads "Quote under review · Ana (buyer) · Waiting for the buyer" [instruction Task 5; Design "Ribbon"]', async () => {
    const page = (await cara.get(`/cases/${CASE_1}`)).body;
    expect(page.split('will show as a GAP to the buyer').length - 1).toBeGreaterThanOrEqual(3);
    expect(page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain('3 gaps: freight, insurance, tax');
    expect(ribbonOf(page)).toContain('Quote under review · Ana (buyer) · Waiting for the buyer');
    expect(ribbonOf(page)).toContain('gaps 3');
  });

  it('a second gap row for the same revision and field is refused by the database [4.3 UNIQUE (revision_id, field)]', async () => {
    const [g] = await t.sqlAdmin('select * from gaps where revision_id = $1 and field = $2', [r1, 'freight']);
    await expectDbRefuses(t, `insert into gaps (id, revision_id, quote_id, case_id, supplier_org_id, field, status) values (gen_random_uuid(), $1, $2, $3, $4, 'freight', 'open')`, [g.revision_id, g.quote_id, g.case_id, g.supplier_org_id]);
    expect((await t.sqlAdmin('select count(*)::int as n from gaps'))[0].n).toBe(3);
  });

  it('Cara r2 fills freight and insurance, tax still blank: r1\'s three gaps → closed_by_revision; r2 has exactly one open gap row (tax); count 1 everywhere [4.2 gap states; contract 6.2 quote.revise]', async () => {
    const r = await ok(supplierAct(cara, 'quote.revise', { ...C_R1, freight: '140.00', insurance: 'in freight' }));
    r2 = r.result.revisionId;
    expect(r.result.gaps).toEqual(['tax']);
    expect(await gapRows(r1)).toEqual([{ field: 'freight', status: 'closed_by_revision' }, { field: 'insurance', status: 'closed_by_revision' }, { field: 'tax', status: 'closed_by_revision' }]);
    expect(await gapRows(r2)).toEqual([{ field: 'tax', status: 'open' }]);
    expect(await counts()).toEqual(all(1));
    expect((await cara.get(`/api/cases/${CASE_1}`)).json().case.gaps).toBe(1);
    const q = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((x: any) => x.supplierOrgId === ORG.C);
    expect(q.openGaps).toEqual(['tax']);
    const rev1 = q.revisions.find((x: any) => x.revisionNo === 1);
    expect(rev1.gaps.map((g: any) => g.status)).toEqual(['closed_by_revision', 'closed_by_revision', 'closed_by_revision']);
    // the current revision's facts show one gap mark; r1's history line may repeat its own
    const block = blockOf((await ana.get(`/cases/${CASE_1}`)).body, 'C');
    expect(block).toContain('GAP · not stated');
    expect(block).toContain('140.00');
  });

  it('Ben quotes with one blank (insurance): his one gap adds to the case count (2), but not to Cara\'s own count (1) [contract 6.2 "open gaps on the current revision of every live quote"]', async () => {
    const r = await ok(supplierAct(ben, 'quote.submit', { ...B_R1, insurance: undefined }));
    expect(r.result.gaps).toEqual(['insurance']);
    expect(await counts()).toEqual(all(2));
    expect((await cara.get(`/api/cases/${CASE_1}`)).json().case.gaps).toBe(1);
    expect((await ben.get(`/api/cases/${CASE_1}`)).json().case.gaps).toBe(1);
  });

  it('Cara r3 states everything: no new gap row, r2\'s gap → closed_by_revision, a goods + freight total appears; only Ben\'s gap is left (1) [instruction Output "a later revision that fills it closes it"]', async () => {
    const r = await ok(supplierAct(cara, 'quote.revise', C_FULL));
    r3 = r.result.revisionId;
    expect(r.result.gaps).toEqual([]);
    expect(await gapRows(r3)).toEqual([]);
    expect(await gapRows(r2)).toEqual([{ field: 'tax', status: 'closed_by_revision' }]);
    expect((await t.sqlAdmin(`select count(*)::int as n from gaps where supplier_org_id = $1 and status = 'open'`, [ORG.C]))[0].n).toBe(0);
    expect((await t.sqlAdmin('select count(*)::int as n from gaps where supplier_org_id = $1', [ORG.C]))[0].n).toBe(4);
    expect(await counts()).toEqual(all(1));
    expect((await cara.get(`/api/cases/${CASE_1}`)).json().case.gaps).toBe(0);
    const q = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((x: any) => x.supplierOrgId === ORG.C);
    expect(q.openGaps).toEqual([]);
    expect(q.revisions.find((x: any) => x.state === 'current').goodsPlusFreight).toBe('49790.30'); // 3.2 "C r2 = 49,790.30"
  });

  it('a revision may open a gap again: Ben r2 fills insurance but leaves tax blank → one new open row (tax), the old one closed [G-Completeness "not a block"]', async () => {
    const r = await ok(supplierAct(ben, 'quote.revise', { ...B_R2, taxStatus: '' }));
    expect(r.result.gaps).toEqual(['tax']);
    expect(await t.sqlAdmin(`select field, status from gaps where supplier_org_id = $1 order by status, field`, [ORG.B])).toEqual([{ field: 'insurance', status: 'closed_by_revision' }, { field: 'tax', status: 'open' }]);
    expect(await counts()).toEqual(all(1));
  });

  it('a withdrawn quote\'s gaps leave the count: Ben withdraws → gaps 0 everywhere [contract 6.2 "live quote"]', async () => {
    await ok(supplierAct(ben, 'quote.withdraw', {}));
    expect(await counts()).toEqual(all(0));
  });
});

describe('Extra: one audit and one outbox event per success; one denied audit event per refusal; no terms in the outbox', () => {
  let t: TestApp; let ana: Client;
  beforeAll(async () => { t = await createTestApp(); ana = await openCase(t); });
  afterAll(async () => { await t.close(); });

  it('rfq.save twice: each one audit event and one rfq.draft_saved outbox event; the second replaces the draft and the ticks [contract 6.2 rfq.save "creates or replaces"]', async () => {
    await expectOneOk(t, () => buyerAct(t, ana, 'rfq.save', { ...LOT, invitees: [ORG.B, ORG.C, ORG.D] }), 'rfq.save', 'rfq.draft_saved', 'ana');
    await expectOneOk(t, () => buyerAct(t, ana, 'rfq.save', { ...LOT, region: 'Region South', invitees: [ORG.C] }), 'rfq.save', 'rfq.draft_saved', 'ana');
    expect((await t.sqlAdmin('select count(*)::int as n from rfqs'))[0].n).toBe(1);
    const rfq = (await ana.get(`/api/cases/${CASE_1}/rfq`)).json();
    expect([rfq.rfq.region, rfq.rfq.status, rfq.draftInvitees]).toEqual(['Region South', 'draft', [ORG.C]]);
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Draft', version: 3, nextAction: 'Publish request' });
  });

  it('a Draft case with a saved request can still be cancelled with case.cancel (m1 rule kept) [contract 2.1 case.cancel from Draft]', async () => {
    const t2 = await createTestApp();
    try {
      const a = await openCase(t2);
      await ok(act(a, 'rfq.save', { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, invitees: [ORG.B] } }));
      const r = await act(a, 'case.cancel', { caseId: CASE_1, expectedVersion: 2, payload: { reason: 'synthetic' } });
      expect(r.status, r.body).toBe(200);
      expect((await a.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Cancelled');
      expect((await t2.sqlAdmin('select count(*)::int as n from invitations'))[0].n).toBe(0);
    } finally { await t2.close(); }
  });

  it('over the whole story every success wrote exactly one ok audit event and one outbox event, and outbox payloads hold no price or term [instruction Working means 6; data model "payload never holds terms"]', async () => {
    const t2 = await createTestApp();
    try {
      await playStory(t2); // case.open, rfq.publish, 3 clock moves, quote.submit, quote.revise, quote.submit = 8 successes
      const c = await auditCounts(t2);
      expect(c).toEqual({ ok: 8, denied: 0, outbox: 8 });
      expect((await t2.sqlAdmin('select action from audit_events order by id')).map((a: any) => a.action)).toEqual(['case.open', 'rfq.publish', 'clock.advance', 'quote.submit', 'clock.advance', 'quote.revise', 'clock.advance', 'quote.submit']);
      const ob = await t2.sqlAdmin('select type, case_version, supplier_org_id, payload from outbox_events order by seq');
      expect(ob.map((o: any) => o.type)).toEqual(['case.opened', 'rfq.published', 'clock.advanced', 'quote.submitted', 'clock.advanced', 'quote.revised', 'clock.advanced', 'quote.submitted']);
      expect(ob.filter((o: any) => o.type.startsWith('quote.')).map((o: any) => o.supplier_org_id)).toEqual([ORG.B, ORG.B, ORG.C]);
      const text = JSON.stringify(ob.map((o: any) => o.payload));
      for (const s of ['50.10', '49.80', '49.70', '50049.90', '49750.20', '49650.30', '150.00', '120.00', 'in freight', 'excluded']) expect(text).not.toContain(s);
    } finally { await t2.close(); }
  });

  it('an unknown m2-looking action → 422 and one denied audit event [contract 2.2 "unknown action"]', async () => {
    await expectOneDenied(t, () => act(ana, 'quote.select', { caseId: CASE_1, expectedVersion: 3, payload: {} }), 422, undefined, 'invalid_input');
    await expectOneDenied(t, () => act(ana, 'rfq.supersede', { caseId: CASE_1, expectedVersion: 3, payload: {} }), 422, undefined, 'invalid_input');
  });
});

describe('Extra: the HTML form routes play the same actions (contract 6.7)', () => {
  let t: TestApp; let ana: Client; let ben: Client;
  beforeAll(async () => { t = await createTestApp(); ana = await openCase(t); ben = await t.as('ben'); });
  afterAll(async () => { await t.close(); });

  const lotForm = { metal: LOT.metal, grossG: LOT.grossG, fineness: LOT.fineness, currency: LOT.currency, priceBasis: LOT.priceBasis, region: LOT.region, deliveryFrom: LOT.deliveryFrom, deliveryTo: LOT.deliveryTo, quoteDeadline: LOT.quoteDeadline, decideBy: LOT.decideBy };

  it('POST /cases/:id/rfq do=save → 303 to the case page; the draft is stored and "Fine g 999.000" is shown [contract 6.7; instruction Task 2]', async () => {
    const r = await ana.postForm(`/cases/${CASE_1}/rfq`, { ...lotForm, do: 'save', invitees: ORG.B, expectedVersion: '1' });
    expect(r.status).toBe(303);
    expect(r.headers.location).toContain(`/cases/${CASE_1}`);
    expect((await ana.get(`/api/cases/${CASE_1}/rfq`)).json().rfq).toMatchObject({ status: 'draft', fineG: '999.000' });
    expect((await ana.get(`/cases/${CASE_1}`)).body).toContain('999.000');
  });

  it('POST /cases/:id/rfq do=publish → 303; the case is "Request issued" and Ben sees it on his desk as "Invited to quote" [contract 6.7; instruction Task 2, 3]', async () => {
    const r = await ana.postForm(`/cases/${CASE_1}/rfq`, { ...lotForm, do: 'publish', invitees: ORG.B, expectedVersion: '2' });
    expect(r.status).toBe(303);
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Request issued');
    const desk = (await ben.get('/desk')).body;
    expect(desk).toContain(CASE_1);
    expect(desk).toContain('Invited to quote');
  });

  it('a refused form post shows the reason and saves nothing: Ben posts "per gross gram" → "Price basis differs from request" [contract 6.7 "a refusal shows the reason, nothing saved"; T23]', async () => {
    const before = await m2Snapshot(t);
    const r = await ben.postForm(`/cases/${CASE_1}/quote`, { do: 'submit', currency: 'SYN', priceBasis: 'per gross gram', unitPrice: '50.10', freight: '150.00', insurance: 'in freight', taxStatus: 'excluded', validUntil: 'D3 17:00', expectedVersion: '1' });
    const shown = r.status === 303 ? (await ben.get(r.headers.location)).body : r.body;
    expect(shown).toContain('Price basis differs from request');
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
  });

  it('POST /cases/:id/quote do=submit with freight left blank → 303; one quote with one gap (freight), goods total 50,049.90 SYN on the page [contract 6.7; instruction Task 3, 5]', async () => {
    const r = await ben.postForm(`/cases/${CASE_1}/quote`, { do: 'submit', currency: 'SYN', priceBasis: 'per fine gram', unitPrice: '50.10', freight: '', insurance: 'in freight', taxStatus: 'excluded', validUntil: 'D3 17:00', expectedVersion: '1' });
    expect(r.status).toBe(303);
    const q = (await ben.get(`/api/cases/${CASE_1}/quotes`)).json().quotes[0];
    expect(q.openGaps).toEqual(['freight']);
    expect(q.revisions[0].goodsTotal).toBe('50049.90');
    const page = (await ben.get(`/cases/${CASE_1}`)).body;
    expect(page).toContain('50,049.90 SYN');
    expect(page).toContain('SYNTHETIC DEMO');
  });

  it('POST /cases/:id/quote do=revise → 303, revision 2; POST /cases/:id/quote/withdraw → 303, quote withdrawn [contract 6.7]', async () => {
    const r = await ben.postForm(`/cases/${CASE_1}/quote`, { do: 'revise', currency: 'SYN', priceBasis: 'per fine gram', unitPrice: '49.80', freight: '120.00', insurance: 'in freight', taxStatus: 'excluded', validUntil: 'D3 17:00', expectedVersion: '2' });
    expect(r.status).toBe(303);
    expect((await t.sqlAdmin('select current_revision_no from quotes'))[0].current_revision_no).toBe(2);
    const w = await ben.postForm(`/cases/${CASE_1}/quote/withdraw`, { reason: 'synthetic', expectedVersion: '3' });
    expect(w.status).toBe(303);
    expect((await t.sqlAdmin('select status from quotes'))[0].status).toBe('withdrawn');
  });

  it('POST /cases/:id/invitations and …/revoke → 303 each; C is invited, then revoked with the reason [contract 6.7; instruction Task 8]', async () => {
    const add = await ana.postForm(`/cases/${CASE_1}/invitations`, { supplierOrgId: ORG.C, expectedVersion: String(await caseVersion(t)) });
    expect(add.status).toBe(303);
    const [inv] = await t.sqlAdmin('select id, status from invitations where supplier_org_id = $1', [ORG.C]);
    expect(inv.status).toBe('active');
    const cara = await t.as('cara');
    expect((await cara.get(`/cases/${CASE_1}`)).status).toBe(200);
    const rev = await ana.postForm(`/cases/${CASE_1}/invitations/${inv.id}/revoke`, { reason: 'synthetic form revoke', expectedVersion: String(await caseVersion(t)) });
    expect(rev.status).toBe(303);
    expect((await t.sqlAdmin('select status, revoke_reason from invitations where id = $1', [inv.id]))[0]).toEqual({ status: 'revoked', revoke_reason: 'synthetic form revoke' });
    expect((await cara.get(`/cases/${CASE_1}`)).status).toBe(404);
  });

  it('POST /tower/orgs/:orgId/status do=suspend, then do=reinstate → 303 each, as Priya [contract 6.7]', async () => {
    const priya = await t.as('priya');
    const s = await priya.postForm(`/tower/orgs/${ORG.D}/status`, { do: 'suspend', reason: 'synthetic' });
    expect(s.status).toBe(303);
    expect((await t.sqlAdmin('select status from organizations where id = $1', [ORG.D]))[0].status).toBe('suspended');
    const page = (await priya.get('/tower')).body;
    expect(page).toContain('suspended');
    const r = await priya.postForm(`/tower/orgs/${ORG.D}/status`, { do: 'reinstate', reason: 'synthetic' });
    expect(r.status).toBe(303);
    expect((await t.sqlAdmin('select status from organizations where id = $1', [ORG.D]))[0].status).toBe('approved');
  });

  it('POST /cases/:id/rfq/cancel → 303; the case is "Cancelled" [contract 6.7; 6.2 rfq.cancel]', async () => {
    const r = await ana.postForm(`/cases/${CASE_1}/rfq/cancel`, { reason: 'synthetic', expectedVersion: String(await caseVersion(t)) });
    expect(r.status).toBe(303);
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Cancelled');
  });

  it('the public page marks "Request and invite" and "Quote in private" as built in m2 [instruction Design "Public page"]', async () => {
    const page = (await t.anonymous().get('/')).body;
    expect(page).toContain('SYNTHETIC DEMO');
    expect(page.split('Built (m2)').length - 1).toBeGreaterThanOrEqual(2);
  });
});

describe('Extra: the sample loader, POST /api/demo/sample (contract 6.2 demo.sample, 6.6; instruction Task 10, Working means 6)', () => {
  let t: TestApp; let priya: Client;
  let auditBefore = 0; let outboxBefore = 0;
  beforeAll(async () => {
    t = await createTestApp(); priya = await t.as('priya');
    auditBefore = (await t.sqlAdmin('select coalesce(max(id), 0)::int as n from audit_events'))[0].n;
    outboxBefore = (await t.sqlAdmin('select coalesce(max(seq), 0)::int as n from outbox_events'))[0].n;
  });
  afterAll(async () => { await t.close(); });

  for (const p of ALL_PERSONAS.filter((x) => x !== 'priya')) {
    it(`${p} (not the operator) → 403, nothing is played [contract 6.6 "POST /api/demo/sample: 403"]`, async () => {
      const r = await (await t.as(p)).post('/api/demo/sample', {});
      expectError(r, 403, 'forbidden');
      expect((await t.sqlAdmin('select count(*)::int as n from cases'))[0].n).toBe(0);
      expect((await t.sqlAdmin('select count(*)::int as n from outbox_events'))[0].n).toBe(outboxBefore);
    });
  }

  it('signed out → 404 [contract 2.2 "not signed in"]', async () => {
    expectError(await t.anonymous().post('/api/demo/sample', {}), 404, 'not_found');
    expect((await t.sqlAdmin('select count(*)::int as n from cases'))[0].n).toBe(0);
  });

  it('Priya loads the sample on a fresh demo: 200 { ok, caseId: PMGT-2027-001 }; the clock is D1 11:30 [instruction Task 10; contract 6.2 demo.sample]', async () => {
    auditBefore = (await t.sqlAdmin('select coalesce(max(id), 0)::int as n from audit_events'))[0].n;
    const r = await priya.post('/api/demo/sample', {});
    expect(r.status, r.body).toBe(200);
    expect(r.json()).toMatchObject({ ok: true, caseId: CASE_1 });
    expect((await priya.get('/api/clock')).json().label).toBe('D1 11:30');
  });

  it('the story is the design review\'s: lot 999.000 fine g to B and C; B r1 50.10 (superseded) and r2 49.80 (current); C r1 49.70 with three gaps; case "Quotes under review", gaps 3 [3.2; contract 6.5]', async () => {
    const ana = await t.as('ana');
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Quotes under review', responsible: 'Ana (A)', gaps: 3 });
    const rfq = (await ana.get(`/api/cases/${CASE_1}/rfq`)).json();
    expect(rfq.rfq).toMatchObject({ status: 'open', metal: 'Gold bars', grossG: '1000.000', fineness: '999.0', fineG: '999.000', currency: 'SYN', region: 'Region North', deliveryFrom: 'D5', deliveryTo: 'D9', quoteDeadline: 'D2 17:00', decideBy: 'D4 17:00' });
    expect(rfq.invitations.map((i: any) => i.supplierOrgId).sort()).toEqual([ORG.B, ORG.C].sort());
    const quotes = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes;
    const b = quotes.find((q: any) => q.supplierOrgId === ORG.B); const c = quotes.find((q: any) => q.supplierOrgId === ORG.C);
    const rows = (q: any) => q.revisions.slice().sort((x: any, y: any) => x.revisionNo - y.revisionNo).map((r: any) => [r.revisionNo, r.unitPrice, r.goodsTotal, r.freight, r.insurance, r.taxStatus, r.validUntil, r.submittedAt, r.state]);
    expect(rows(b).map((r: any) => r.slice(0, 7).concat(r[8]))).toEqual([
      [1, '50.10', '50049.90', '150.00', 'in freight', 'excluded', 'D3 17:00', 'superseded'],
      [2, '49.80', '49750.20', '120.00', 'in freight', 'excluded', 'D3 17:00', 'current'],
    ]);
    expect(rows(c).map((r: any) => r.slice(0, 7).concat(r[8]))).toEqual([[1, '49.70', '49650.30', null, null, null, 'D2 12:00', 'current']]);
    expect(c.openGaps.slice().sort()).toEqual(['freight', 'insurance', 'tax']);
    const times = await t.sqlAdmin('select o.letter, r.revision_no, r.submitted_at from quote_revisions r join quotes q on q.id = r.quote_id join organizations o on o.id = q.supplier_org_id order by r.submitted_at');
    expect(times.map((x: any) => [x.letter, x.revision_no, new Date(x.submitted_at).toISOString()])).toEqual([['B', 1, '2027-01-04T14:00:00.000Z'], ['B', 2, '2027-01-05T10:00:00.000Z'], ['C', 1, '2027-01-05T11:30:00.000Z']]);
  });

  it('each step is a normal action of that synthetic person, audited with reason_code "demo.sample"; the last event is "demo.sample" by Priya [instruction Working means 6; contract 6.2]', async () => {
    const rows = await t.sqlAdmin('select action, result, actor_user_id, reason_code from audit_events where id > $1 order by id', [auditBefore]);
    expect(rows.every((r: any) => r.result === 'ok')).toBe(true);
    expect(rows.every((r: any) => r.reason_code === 'demo.sample'), JSON.stringify(rows.map((r: any) => [r.action, r.reason_code]))).toBe(true);
    const who = (id: string) => Object.entries(t.personas).find(([, v]) => (v as any).userId === id)?.[0];
    const steps = rows.filter((r: any) => r.action !== 'clock.advance').map((r: any) => [r.action, who(r.actor_user_id)]);
    expect(steps).toEqual([['case.open', 'ana'], ['rfq.publish', 'ana'], ['quote.submit', 'ben'], ['quote.revise', 'ben'], ['quote.submit', 'cara'], ['demo.sample', 'priya']]);
    expect(rows.map((r: any) => r.action)).toEqual(['case.open', 'rfq.publish', 'clock.advance', 'quote.submit', 'clock.advance', 'quote.revise', 'clock.advance', 'quote.submit', 'demo.sample']);
  });

  it('each step wrote its own outbox event; the loader wrote none of its own [contract 6.2 demo.sample "Outbox type: none of its own"]', async () => {
    const types = (await t.sqlAdmin('select type from outbox_events where seq > $1 order by seq', [outboxBefore])).map((o: any) => o.type);
    expect(types).toEqual(['case.opened', 'rfq.published', 'clock.advanced', 'quote.submitted', 'clock.advanced', 'quote.revised', 'clock.advanced', 'quote.submitted']);
  });

  it('a second call → 409 "Reset the demo first"; nothing is played twice [instruction Claude decides; contract 6.2]', async () => {
    const before = await m2Snapshot(t);
    const r = await priya.post('/api/demo/sample', {});
    expect(r.status).toBe(409);
    expect(r.json().error.message).toBe('Reset the demo first');
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    expect((await t.sqlAdmin('select count(*)::int as n from cases'))[0].n).toBe(1);
  });

  it('the control tower says so: the sample button is blocked (data-testid="sample-blocked", "Reset the demo first"), with no price or term [contract 6.7 page markers]', async () => {
    const page = (await priya.get('/tower')).body;
    expect(page).toContain('data-testid="sample-blocked"');
    expect(page).toContain('Reset the demo first');
    for (const s of ['49.70', '49.80', '50.10', '49,650.30', '49,750.20']) expect(page).not.toContain(s);
  });

  it('privacy holds for the loaded story, and the people carry on normally: Ben sees only his quote and revises (r3), not marked as sample [T1; contract 6.2]', async () => {
    const ben = await t.as('ben');
    const body = (await ben.get(`/api/cases/${CASE_1}/quotes`)).body;
    expect(body).not.toContain('49.70');
    expect(body).not.toContain(ORG.C);
    const r = await supplierAct(ben, 'quote.revise', { ...B_R2, freight: '115.00' });
    expect(r.status, r.body).toBe(200);
    expect(r.json().result.revisionNo).toBe(3);
    const [a] = await t.sqlAdmin('select action, reason_code from audit_events order by id desc limit 1');
    expect(a.action).toBe('quote.revise');
    expect(a.reason_code).not.toBe('demo.sample');
  });

  it('after a reset the sample can be loaded again, once [instruction Task 10 "and reset the demo"; contract 2.1 demo.reset]', async () => {
    expect((await priya.post('/api/demo/reset', {})).status).toBe(200);
    expect((await t.sqlAdmin('select count(*)::int as n from cases'))[0].n).toBe(0);
    expect((await t.sqlAdmin('select count(*)::int as n from rfqs'))[0].n).toBe(0);
    const p2 = await t.as('priya');
    const r = await p2.post('/api/demo/sample', {});
    expect(r.status, r.body).toBe(200);
    expect((await t.sqlAdmin('select count(*)::int as n from quote_revisions'))[0].n).toBe(3);
    expect((await p2.post('/api/demo/sample', {})).status).toBe(409);
  });
});

describe('Extra: when the sample loader refuses on a demo that is not fresh', () => {
  it('a case already exists (Ana opened one) → 409 "Reset the demo first", nothing played [contract 6.2 "no case yet"]', async () => {
    const t = await createTestApp();
    try {
      await openCase(t);
      const r = await (await t.as('priya')).post('/api/demo/sample', {});
      expect(r.status).toBe(409);
      expect(r.json().error.message).toBe('Reset the demo first');
      expect((await t.sqlAdmin('select count(*)::int as n from rfqs'))[0].n).toBe(0);
    } finally { await t.close(); }
  });

  it('no case, but the clock is at D0 14:00 → 409 "Reset the demo first" (the clock never moves back) [contract 6.2 "clock before D0 14:00"; A23]', async () => {
    const t = await createTestApp();
    try {
      await moveClockTo(t, 'D0 14:00');
      const r = await (await t.as('priya')).post('/api/demo/sample', {});
      expect(r.status).toBe(409);
      expect(r.json().error.message).toBe('Reset the demo first');
      expect((await t.sqlAdmin('select count(*)::int as n from cases'))[0].n).toBe(0);
      expect(new Date((await clockRow(t)).current_at).toISOString()).toBe('2027-01-04T14:00:00.000Z');
    } finally { await t.close(); }
  });

  it('no case and the clock at D0 13:59 → the sample still loads [contract 6.2 "clock before D0 14:00"]', async () => {
    const t = await createTestApp();
    try {
      await moveClockTo(t, 'D0 13:59');
      const r = await (await t.as('priya')).post('/api/demo/sample', {});
      expect(r.status, r.body).toBe(200);
      expect((await (await t.as('priya')).get('/api/clock')).json().label).toBe('D1 11:30');
    } finally { await t.close(); }
  });

  it('the form route POST /tower/sample → 303 to the tower, and the story is loaded [contract 6.7]', async () => {
    const t = await createTestApp();
    try {
      const priya = await t.as('priya');
      const r = await priya.postForm('/tower/sample', {});
      expect(r.status).toBe(303);
      expect(r.headers.location).toContain('/tower');
      expect((await t.sqlAdmin('select count(*)::int as n from quote_revisions'))[0].n).toBe(3);
      const cases = (await priya.get('/api/tower/cases')).json().cases;
      expect(cases[0]).toMatchObject({ caseId: CASE_1, status: 'Quotes under review', gaps: 3 });
    } finally { await t.close(); }
  });
});
