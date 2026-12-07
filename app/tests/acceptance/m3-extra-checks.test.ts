// m3 extra checks: stale `expectedVersion`, idempotency keys, one audit + one outbox event per success, one denied audit
// and no outbox per refusal, outbox payloads without terms, the earlier buyer actions from the new case statuses, the
// form routes of contract 7.3 and the sample story as a start (design review 3.1 "commit or nothing", 4.3 "Optimistic
// control", "Idempotency", "Audit + outbox atomic", 4.4 `correction.requested`; m2 job file "Working means"; contract 2,
// 2.3, 7, 7.1, 7.3, 7.4). SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { expectError } from './helpers.js';
import { CASE_1, ORG, B_R1, C_FULL, act, ok, playStory, publishLot, supplierAct, buyerAct, caseVersion, auditCounts, expectOneOk, expectOneDenied } from './m2-helpers.js';
import { REASON, B_R3, text, ribbonOf, comparison, col, snap, correct, count, buyerCase, expectNothingWritten, m3Snapshot } from './m3-helpers.js';

type Story = Awaited<ReturnType<typeof playStory>>;
const TERMS = [REASON, 'Please state', '49.70', '49.80', '49.75', '49650', '49750', '49870', '49790', '120.00', '140.00', 'in freight', 'excluded', 'per fine gram'];

describe('m3 extra: optimistic control (stale expectedVersion)', () => {
  let t: TestApp; let s: Story;
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); });
  afterAll(async () => { await t.close(); });

  for (const [action, payload] of [['comparison.snapshot', () => ({})], ['correction.request', (s: Story) => ({ revisionId: s.c1.revisionId, reason: REASON })]] as Array<[string, (s: Story) => Record<string, unknown>]>) {
    it(`${action} with a stale expectedVersion → 409 stale_version, one denied audit, no outbox, nothing written [4.3 "Optimistic control"; contract 2.2]`, async () => {
      const v = await caseVersion(t);
      await expectNothingWritten(t, () => expectOneDenied(t, () => act(s.ana, action, { caseId: CASE_1, expectedVersion: v - 1, payload: payload(s) }), 409, undefined, 'stale_version'));
    });

    it(`${action} without expectedVersion → 422, nothing written [contract 2.2 "missing expectedVersion where required"]`, async () => {
      await expectNothingWritten(t, () => expectOneDenied(t, () => act(s.ana, action, { caseId: CASE_1, payload: payload(s) }), 422, undefined, 'invalid_input'));
    });

    it(`${action}: a supplier with a stale version gets 409 (version before permission); Dev, who cannot see the case, gets 404 even with a stale version [contract 2 check order; 6.2 "the version check comes before the permission check"]`, async () => {
      const v = await caseVersion(t);
      expectError(await act(s.ben, action, { caseId: CASE_1, expectedVersion: v - 1, payload: payload(s) }), 409, 'stale_version');
      expectError(await act(await t.as('dev'), action, { caseId: CASE_1, expectedVersion: v - 1, payload: payload(s) }), 404, 'not_found');
      expect([await count(t, 'comparison_snapshots'), await count(t, 'correction_requests')]).toEqual([0, 0]);
    });
  }

  it('two reviews raced from the same page version: the second → 409 stale_version; one snapshot [4.3 "Optimistic control"; contract 7.1 "Case version + 1 either way"]', async () => {
    const v = await caseVersion(t);
    expect((await act(s.ana, 'comparison.snapshot', { caseId: CASE_1, expectedVersion: v, payload: {} })).status).toBe(200);
    expectError(await act(s.ana, 'comparison.snapshot', { caseId: CASE_1, expectedVersion: v, payload: {} }), 409, 'stale_version');
    expect(await count(t, 'comparison_snapshots')).toBe(1);
  });

  it('Ana\'s page version is stale after Ben revised: her correction with the old version → 409 stale_version, no row [4.3; contract 2.2]', async () => {
    const v = await caseVersion(t);
    await ok(supplierAct(s.ben, 'quote.revise', B_R3));
    expectError(await act(s.ana, 'correction.request', { caseId: CASE_1, expectedVersion: v, payload: { revisionId: s.c1.revisionId, reason: REASON } }), 409, 'stale_version');
    expect(await count(t, 'correction_requests')).toBe(0);
  });
});

describe('m3 extra: idempotency keys', () => {
  let t: TestApp; let s: Story; let v = 0; let first: any;
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); v = await caseVersion(t); });
  afterAll(async () => { await t.close(); });
  const body = () => ({ caseId: CASE_1, expectedVersion: v, payload: { revisionId: s.c1.revisionId, reason: REASON }, idempotencyKey: 'synthetic-correction-1' });

  it('correction.request with a key → 200, one audit and one outbox event [contract 2.3]', async () => {
    first = (await expectOneOk(t, () => act(s.ana, 'correction.request', body()), 'correction.request', 'correction.requested', 'ana')).json();
    expect(first.result.quoteStatus).toBe('correction_requested');
  });

  it('the same key and payload again → the stored answer (not "Returned for correction", not stale), no new audit or outbox event, still one row [contract 2.3 "Same key and same hash → the stored result"]', async () => {
    const before = await auditCounts(t);
    const state = await m3Snapshot(t);
    const r = await act(s.ana, 'correction.request', body());
    expect(r.status, r.body).toBe(200);
    expect(r.json()).toEqual(first);
    expect(await auditCounts(t)).toEqual(before);
    expect(await m3Snapshot(t)).toEqual(state);
    expect(await count(t, 'correction_requests')).toBe(1);
  });

  it('the same key with another reason → 409 idempotency_conflict, one denied audit, no outbox, the stored reason unchanged [contract 2.3 "Same key, different hash"]', async () => {
    await expectOneDenied(t, () => act(s.ana, 'correction.request', { ...body(), payload: { revisionId: s.c1.revisionId, reason: 'Synthetic: another reason.' } }), 409, undefined, 'idempotency_conflict');
    expect(await t.sqlAdmin('select reason from correction_requests')).toEqual([{ reason: REASON }]);
  });

  it('the same key used by another person is not Ana\'s key: Ben gets his own refusal (403), no stored answer [contract 2.3 "Scope: (actor, action, key)"]', async () => {
    const r = await act(s.ben, 'correction.request', { ...body(), expectedVersion: await caseVersion(t) });
    expectError(r, 403, 'forbidden');
  });

  it('comparison.snapshot with a key, sent twice → the same answer, one audit and outbox event, one snapshot, case version moved once [contract 2.3]', async () => {
    const cv = await caseVersion(t);
    const b = { caseId: CASE_1, expectedVersion: cv, payload: {}, idempotencyKey: 'synthetic-review-1' };
    const before = await auditCounts(t);
    const r1 = await act(s.ana, 'comparison.snapshot', b);
    const r2 = await act(s.ana, 'comparison.snapshot', b);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    expect(r2.json()).toEqual(r1.json());
    const after = await auditCounts(t);
    expect({ ok: after.ok - before.ok, outbox: after.outbox - before.outbox, denied: after.denied - before.denied }).toEqual({ ok: 1, outbox: 1, denied: 0 });
    expect(await count(t, 'comparison_snapshots')).toBe(1);
    expect(await caseVersion(t)).toBe(cv + 1);
  });
});

describe('m3 extra: audit and outbox events of the correction loop', () => {
  let t: TestApp; let s: Story; let snapshotId = ''; let correctionId = '';
  beforeAll(async () => {
    t = await createTestApp(); s = await playStory(t);
    snapshotId = (await ok(snap(t, s.ana))).result.snapshotId;
    correctionId = (await ok(correct(t, s.ana, s.c1.revisionId, REASON))).result.correctionId;
    await ok(supplierAct(s.cara, 'quote.revise', C_FULL));
  });
  afterAll(async () => { await t.close(); });

  it('the `correction.requested` outbox event is about Velmora (C) only and carries the case and its version [contract 7.1 "about that supplier only"; 4.4]', async () => {
    const rows = await t.sqlAdmin(`select type, case_id, supplier_org_id from outbox_events where type = 'correction.requested'`);
    expect(rows).toEqual([{ type: 'correction.requested', case_id: CASE_1, supplier_org_id: ORG.C }]);
  });

  it('Ben cannot read the `correction.requested` event (API and RLS); Cara and Ana can [contract 6.6 "never another supplier\'s"; data model `outbox_events`]', async () => {
    const types = async (c: Client) => (await c.get(`/api/cases/${CASE_1}/events`)).json().events.map((e: any) => e.type);
    expect(await types(s.ben)).not.toContain('correction.requested');
    expect(await types(s.cara)).toContain('correction.requested');
    expect(await types(s.ana)).toEqual(expect.arrayContaining(['correction.requested', 'comparison.reviewed', 'quote.revised']));
    expect(await t.sqlAs('ben', `select 1 from outbox_events where type = 'correction.requested'`)).toEqual([]);
    expect(await t.sqlAs('ben', `select 1 from outbox_events where supplier_org_id = $1`, [ORG.C])).toEqual([]);
  });

  it('no m3 outbox payload holds a price, a term or the reason [data model "payload never holds terms"; contract 7.3 "no price, term or reason"]', async () => {
    const rows = await t.sqlAdmin(`select type, payload::text as p from outbox_events where type in ('comparison.reviewed', 'correction.requested', 'quote.revised')`);
    expect(rows.map((r: any) => r.type).sort()).toEqual(['comparison.reviewed', 'correction.requested', 'quote.revised', 'quote.revised']);
    for (const r of rows) for (const term of TERMS) expect(r.p ?? '', `${r.type}: ${term}`).not.toContain(term);
  });

  it('no outbox row that Ben can read names Cara\'s quote, revision, correction or the snapshot [3.4 "Hidden from each supplier"; contract 6.6]', async () => {
    const rows = await t.sqlAs('ben', 'select type, target_id::text as target, payload::text as p from outbox_events');
    for (const r of rows) for (const id of [s.c1.revisionId, s.c1.quoteId, correctionId, snapshotId, ORG.C]) expect(`${r.target} ${r.p}`, `${r.type}: ${id}`).not.toContain(id);
  });

  it('no outbox payload a supplier can read tells how many quotes the buyer compared (that would show another supplier quoted) [3.4 "Hidden from each supplier: whether others were invited"; job file Task 8]', async () => {
    for (const p of ['ben', 'cara'] as const) {
      const rows = await t.sqlAs(p, `select type, payload::text as p from outbox_events where type like 'comparison.%'`);
      expect(rows.map((r: any) => `${r.type} ${r.p}`), p).toEqual([]);
    }
  });

  it('the events Ana lists carry only { seq, type, caseId, caseVersion, createdAt } [contract 3 `/events`]', async () => {
    for (const e of (await s.ana.get(`/api/cases/${CASE_1}/events`)).json().events) expect(Object.keys(e).sort()).toEqual(['caseId', 'caseVersion', 'createdAt', 'seq', 'type']);
  });

  it('the audit trail has one ok event each for comparison.snapshot and correction.request by Ana, and the answer by Cara; Ana\'s list shows her two [contract 2 "one audit event"; 3 `/audit` "own org\'s events"]', async () => {
    const rows = await t.sqlAdmin(`select action, actor_user_id, result from audit_events where action in ('comparison.snapshot', 'correction.request') order by id`);
    expect(rows).toEqual([
      { action: 'comparison.snapshot', actor_user_id: t.personas.ana.userId, result: 'ok' },
      { action: 'correction.request', actor_user_id: t.personas.ana.userId, result: 'ok' },
    ]);
    const mine = (await s.ana.get(`/api/cases/${CASE_1}/audit`)).json().events.map((e: any) => e.action);
    expect(mine).toEqual(expect.arrayContaining(['comparison.snapshot', 'correction.request']));
    expect(mine).not.toContain('quote.revise'); // Cara's organization's event
  });

  it('the control tower audit metadata lists the two actions without the reason [4.3 "Operator metadata only"]', async () => {
    const r = await (await t.as('priya')).get('/api/tower/audit');
    expect(r.json().events.map((e: any) => e.action)).toEqual(expect.arrayContaining(['comparison.snapshot', 'correction.request']));
    expect(r.body).not.toContain(REASON);
  });
});

describe('m3 extra: `comparison.snapshot` needs a quote to compare', () => {
  it('Request issued, no quote yet → 409 "There is no quote to compare", one denied audit, no snapshot [contract 7.1]', async () => {
    const t = await createTestApp();
    try {
      const { ana } = await publishLot(t);
      const r = await expectOneDenied(t, () => snap(t, ana), 409, undefined, 'invalid_state');
      console.log(`[extra observation] comparison.snapshot in "Request issued" → 409 "${r.json().error.message}"`);
      expect(await count(t, 'comparison_snapshots')).toBe(0);
      const cmp = await ana.get(`/api/cases/${CASE_1}/comparison`);
      if (cmp.status === 200) expect(cmp.json()).toMatchObject({ columns: [], reviewed: null });
    } finally { await t.close(); }
  });

  it('the only quote was withdrawn (case back to "Request issued") → 409, no snapshot; the earlier S-1 is out of date [contract 7.1; 6.2 quote.withdraw]', async () => {
    const t = await createTestApp();
    try {
      const { ana } = await publishLot(t);
      const ben = await t.as('ben');
      await ok(supplierAct(ben, 'quote.submit', B_R1));
      await ok(snap(t, ana));
      await ok(supplierAct(ben, 'quote.withdraw', {}));
      expect((await buyerCase(ana)).case.status).toBe('Request issued');
      await expectOneDenied(t, () => snap(t, ana), 409, undefined, 'invalid_state');
      expect(await count(t, 'comparison_snapshots')).toBe(1);
      expect((await comparison(ana)).reviewed).toMatchObject({ label: 'S-1', current: false });
    } finally { await t.close(); }
  });
});

describe('m3 extra: the earlier actions from the new case statuses', () => {
  it('in "Correction requested" Ana may still invite Tessaro (D) and revoke Velmora (C); with C gone the case is "Quotes under review", gaps 0 [contract 7 "also allowed from Correction requested and Revised quote under review"; 7.2]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await ok(correct(t, s.ana, s.c1.revisionId, REASON));
      const can = (await buyerCase(s.ana)).can;
      expect(can).toMatchObject({ invite: true, revokeInvitation: true, cancelRfq: true });
      await expectOneOk(t, () => buyerAct(t, s.ana, 'invitation.add', { supplierOrgId: ORG.D }), 'invitation.add', 'invitation.created', 'ana');
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Correction requested', responsible: 'Cara (C)' });
      await expectOneOk(t, () => buyerAct(t, s.ana, 'invitation.revoke', { invitationId: s.invC, reason: 'synthetic revoke' }), 'invitation.revoke', 'invitation.revoked', 'ana');
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Quotes under review', responsible: 'Ana (A)', nextAction: 'Compare and decide', gaps: 0 });
      expect((await comparison(s.ana)).columns.map((c: any) => c.letter)).toEqual(['B']);
    } finally { await t.close(); }
  });

  it('in "Revised quote under review" Ana may cancel the request: case "Cancelled", final [contract 7; 6.2 rfq.cancel]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await ok(correct(t, s.ana, s.c1.revisionId, REASON));
      await ok(supplierAct(s.cara, 'quote.revise', C_FULL));
      expect((await buyerCase(s.ana)).case.status).toBe('Revised quote under review');
      await expectOneOk(t, () => buyerAct(t, s.ana, 'rfq.cancel', { reason: 'synthetic' }), 'rfq.cancel', 'rfq.cancelled', 'ana');
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Cancelled', nextAction: 'none' });
    } finally { await t.close(); }
  });

  it('Cara may withdraw a returned quote: quote "withdrawn", the case no longer waits for her ("Quotes under review · Ana (A)", gaps 0), column "no · Withdrawn by the supplier" [contract 7.1 quote.withdraw "under_review or correction_requested"; 4.2 quote states]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await ok(correct(t, s.ana, s.c1.revisionId, REASON));
      expect((await s.cara.get(`/api/cases/${CASE_1}`)).json().can).toMatchObject({ withdraw: true });
      const r = (await expectOneOk(t, () => supplierAct(s.cara, 'quote.withdraw', { reason: 'synthetic' }), 'quote.withdraw', 'quote.withdrawn', 'cara')).json();
      expect(r.result.quoteStatus).toBe('withdrawn');
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Quotes under review', responsible: 'Ana (A)', gaps: 0 });
      expect(col(await comparison(s.ana), 'C')).toMatchObject({ selectable: 'no · Withdrawn by the supplier', blocked: true, canReturn: false });
      const again = await supplierAct(s.cara, 'quote.revise', C_FULL);
      expect([again.status, again.json().error.message]).toEqual([409, 'Withdrawn by the supplier']);
    } finally { await t.close(); }
  });

  it('a free revision of a quote that was never returned keeps "Quotes under review" [contract 6.2 "A free revision keeps Quotes under review"; 7.2]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await ok(supplierAct(s.ben, 'quote.revise', B_R3));
      expect((await buyerCase(s.ana)).case).toMatchObject({ status: 'Quotes under review', responsible: 'Ana (A)', nextAction: 'Compare and decide' });
      expect(col(await comparison(s.ana), 'B')).toMatchObject({ knownTotal: '49820.25', history: ['r1 superseded', 'r2 superseded'] });
    } finally { await t.close(); }
  });
});

describe('m3 extra: the form routes of contract 7.3', () => {
  let t: TestApp; let s: Story;
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); });
  afterAll(async () => { await t.close(); });
  const shown = async (c: Client, r: { status: number; body: string; headers: Record<string, any> }) => (r.status === 303 ? (await c.get(r.headers.location)).body : r.body);

  it('POST /cases/:id/comparison/review → 303 to the case page; S-1 is stored and the page says "Reviewed as S-1 at D1 11:30 · current" [contract 7.3 form routes; job file Task 2]', async () => {
    const r = await s.ana.postForm(`/cases/${CASE_1}/comparison/review`, { expectedVersion: String(await caseVersion(t)) });
    expect(r.status).toBe(303);
    expect(r.headers.location).toContain(`/cases/${CASE_1}`);
    expect(await count(t, 'comparison_snapshots')).toBe(1);
    expect(text(await shown(s.ana, r))).toContain('Reviewed as S-1 at D1 11:30 · current');
  });

  it('POST /cases/:id/comparison/review with a stale version: the refusal is shown, nothing saved [contract 6.7 "a refusal shows the reason, nothing saved"]', async () => {
    const before = await m3Snapshot(t);
    const r = await s.ana.postForm(`/cases/${CASE_1}/comparison/review`, { expectedVersion: String((await caseVersion(t)) - 1) });
    expect(r.status).not.toBe(500);
    expect({ ...(await m3Snapshot(t)), audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
  });

  it('POST /cases/:id/corrections without a reason: nothing saved, the quote stays under review [contract 7.3; 4.3 reason NOT NULL]', async () => {
    const before = await m3Snapshot(t);
    const r = await s.ana.postForm(`/cases/${CASE_1}/corrections`, { revisionId: s.c1.revisionId, reason: '', expectedVersion: String(await caseVersion(t)) });
    expect(r.status).not.toBe(500);
    expect({ ...(await m3Snapshot(t)), audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    expect(await count(t, 'correction_requests')).toBe(0);
  });

  it('POST /cases/:id/corrections (revisionId, reason, expectedVersion) → 303; the correction is stored and the ribbon reads "Correction requested · Cara (C) · Submit revised quote · … · gaps 3" [contract 7.3; job file Task 4]', async () => {
    const r = await s.ana.postForm(`/cases/${CASE_1}/corrections`, { revisionId: s.c1.revisionId, reason: REASON, expectedVersion: String(await caseVersion(t)) });
    expect(r.status).toBe(303);
    expect(r.headers.location).toContain(`/cases/${CASE_1}`);
    expect(await t.sqlAdmin('select revision_id, reason from correction_requests')).toEqual([{ revision_id: s.c1.revisionId, reason: REASON }]);
    const rb = ribbonOf(await shown(s.ana, r));
    expect(rb).toContain('Correction requested · Cara (C) · Submit revised quote ·');
    expect(rb).toContain('gaps 3');
  });

  it('a second POST /cases/:id/corrections on the same revision shows "Returned for correction" and saves nothing [job file Task 4 "A second request on the same revision is refused"; contract 6.7]', async () => {
    const before = await m3Snapshot(t);
    const r = await s.ana.postForm(`/cases/${CASE_1}/corrections`, { revisionId: s.c1.revisionId, reason: 'Synthetic second request.', expectedVersion: String(await caseVersion(t)) });
    expect(await shown(s.ana, r)).toContain('Returned for correction');
    expect({ ...(await m3Snapshot(t)), audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    expect(await count(t, 'correction_requests')).toBe(1);
  });

  it('Cara answers through POST /cases/:id/quote do=revise → 303; Ana\'s ribbon reads "Revised quote under review · Ana (A) · Compare and decide · … · gaps 0" and Velmora shows r2 with 49,790.30 SYN [job file Task 5 and 6; contract 6.7]', async () => {
    const v = (await s.cara.get(`/api/cases/${CASE_1}`)).json().case.version;
    const r = await s.cara.postForm(`/cases/${CASE_1}/quote`, { do: 'revise', currency: 'SYN', priceBasis: 'per fine gram', unitPrice: '49.70', freight: '140.00', insurance: 'in freight', taxStatus: 'excluded', validUntil: 'D3 17:00', expectedVersion: String(v) });
    expect(r.status).toBe(303);
    const page = (await s.ana.get(`/cases/${CASE_1}`)).body;
    const rb = ribbonOf(page);
    expect(rb).toContain('Revised quote under review · Ana (A) · Compare and decide ·');
    expect(rb).toContain('gaps 0');
    expect(text(page)).toMatch(/49,790\.30\s*SYN/);
    expect(text(page)).toContain('r1 returned for correction');
    expect(col(await comparison(s.ana), 'C').revision.revisionNo).toBe(2);
  });

  it('the buyer\'s page says where the m4 and m5 buttons would be that they are not built [job file Task "the screen says so where their buttons would be"]', async () => {
    const tx = text((await s.ana.get(`/cases/${CASE_1}`)).body);
    expect(tx).toMatch(/m4/);
    // m5 changed this rule: JARVIS is built now, so the page has its panel instead of a "not built" note.
    expect(tx).toMatch(/SIMULATED JARVIS/);
    expect((await s.ana.get(`/cases/${CASE_1}`)).body).not.toMatch(/action="[^"]*(room|discussion)[^"]*"/i);
  });
});

describe('m3 extra: the sample story as a start', () => {
  it('POST /api/demo/sample as Priya, then Ana compares B r2 (49870.20) and C r1 (no total, 3 gaps) and marks S-1 at D1 11:30 [contract 7.4; job file "after loading the sample story"]', async () => {
    const t = await createTestApp();
    try {
      const r = await (await t.as('priya')).post('/api/demo/sample', {});
      expect(r.status, r.body).toBe(200);
      const ana = await t.as('ana');
      const cmp = await comparison(ana);
      expect(cmp.columns.map((c: any) => [c.letter, c.revision.revisionNo, c.knownTotal, c.selectable])).toEqual([['B', 2, '49870.20', 'yes'], ['C', 1, null, 'yes, with 3 gaps to acknowledge']]);
      expect((await ok(snap(t, ana))).result).toMatchObject({ label: 'S-1', created: true });
      expect((await comparison(ana)).reviewed).toMatchObject({ label: 'S-1', at: 'D1 11:30', current: true });
    } finally { await t.close(); }
  });
});
