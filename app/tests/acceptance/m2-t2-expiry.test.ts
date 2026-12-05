// T2 expired offers, the m2 part, and the expiry sweep's events (design review part 5.1 T2; 3.3 G-Validity, G-Window;
// 4.2 "Expired = decide-by passed without a room, or no current valid quote", quote "expired (sweep + check at use; final [A15])";
// 4.4 `quote.expired`, `rfq.expired`; instruction "Working means" 4, 5, 6; contract 6.3 gates, 6.4 expiry sweep, 6.5 figures).
// The `room.open` parts of T2 belong to m4 and are not tested here. SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { CASE_1, ORG, B_R1, B_R2, C_FULL, labelIso, moveClockTo, playStory, publishLot, supplierAct, buyerAct, auditCounts, expectOneDenied, m2Snapshot } from './m2-helpers.js';

const quoteStatus = async (t: TestApp, org: string) => (await t.sqlAdmin('select status from quotes where supplier_org_id = $1', [org]))[0]?.status;
const rfqStatus = async (t: TestApp) => (await t.sqlAdmin('select status from rfqs where case_id = $1', [CASE_1]))[0].status;
const sweepAudit = (t: TestApp) => t.sqlAdmin(`select action, result, actor_user_id, actor_org_id, reason_code, case_id from audit_events where action in ('quote.expire','rfq.expire') order by id`);
const sweepOutbox = (t: TestApp) => t.sqlAdmin(`select type, case_id, supplier_org_id from outbox_events where type in ('quote.expired','rfq.expired') order by seq`);

/** Move the clock and return what the move wrote: the answer's `expired` and the audit / outbox deltas. */
async function move(t: TestApp, label: string) {
  const before = await auditCounts(t);
  const r = await moveClockTo(t, label);
  const after = await auditCounts(t);
  return { expired: r.json().result.expired, ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox };
}

describe('T2 run 1, the sample figures: C r1 valid until D2 12:00, B r2 until D3 17:00', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client;
  beforeAll(async () => { t = await createTestApp(); ({ ana, ben, cara } = await playStory(t)); });
  afterAll(async () => { await t.close(); });

  it('one minute before (D2 11:59) nothing expires: the move writes only its own audit and outbox event [contract 6.4; 3.3 G-Validity "valid_until > now"]', async () => {
    expect(await move(t, 'D2 11:59')).toEqual({ expired: 0, ok: 1, denied: 0, outbox: 1 });
    expect(await quoteStatus(t, ORG.C)).toBe('under_review');
    expect(await sweepAudit(t)).toEqual([]);
  });

  it('at D2 12:00 Cara\'s quote turns "expired": one quote.expire audit event with no actor and one quote.expired outbox event, next to the clock move\'s own [T2; contract 6.4; instruction Working means 6]', async () => {
    expect(await move(t, 'D2 12:00')).toEqual({ expired: 1, ok: 2, denied: 0, outbox: 2 });
    expect(await quoteStatus(t, ORG.C)).toBe('expired');
    expect(await quoteStatus(t, ORG.B)).toBe('under_review');
    expect(await sweepAudit(t)).toEqual([{ action: 'quote.expire', result: 'ok', actor_user_id: null, actor_org_id: null, reason_code: 'system.demo_clock', case_id: CASE_1 }]);
    const ob = await sweepOutbox(t);
    expect(ob.map((o: any) => o.type)).toEqual(['quote.expired']);
    expect(ob[0].case_id).toBe(CASE_1);
    // the clock move's own event is still there, by Priya
    const [clk] = await t.sqlAdmin(`select actor_user_id, result from audit_events where action = 'clock.advance' order by id desc limit 1`);
    expect(clk).toEqual({ actor_user_id: t.personas.priya.userId, result: 'ok' });
  });

  it('at D2 12:01 the quote is still expired and nothing more is written for it (an expired quote is final) [T2 "clock moved to D2 12:01"; A15]', async () => {
    expect(await move(t, 'D2 12:01')).toEqual({ expired: 0, ok: 1, denied: 0, outbox: 1 });
    expect(await quoteStatus(t, ORG.C)).toBe('expired');
    expect((await sweepAudit(t)).length).toBe(1);
  });

  it('the buyer\'s label for C says "Validity ended at D2 12:00"; the quote is not valid [T2; 3.3 G-Validity exact text; contract 6.3, 6.6]', async () => {
    const quotes = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes;
    const c = quotes.find((q: any) => q.supplierOrgId === ORG.C);
    expect(c.status).toBe('expired');
    expect(c.label).toBe('Validity ended at D2 12:00');
    expect(c.valid).toBe(false);
    const b = quotes.find((q: any) => q.supplierOrgId === ORG.B);
    expect([b.status, b.valid]).toEqual(['under_review', true]);
    expect(b.label ?? '').not.toContain('Validity ended');
  });

  it('Ana\'s case page shows "Validity ended at D2 12:00" in C\'s block, and C\'s revision stays in the history [T2 "the case page … show"; instruction Task 9]', async () => {
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    const at = page.indexOf('data-testid="quote-block-C"');
    expect(at).toBeGreaterThan(-1);
    const next = page.indexOf('data-testid="quote-block-', at + 10);
    const block = page.slice(at, next > at ? next : undefined);
    expect(block).toContain('Validity ended at D2 12:00');
    expect(block).toContain('49.70');
    expect(page).toContain('SYNTHETIC DEMO');
  });

  it('Ana\'s ribbon: still "Quotes under review" (B is live), and C\'s three gaps no longer count: gaps 0 [contract 6.2 status table "live quote"]', async () => {
    const c = (await ana.get(`/api/cases/${CASE_1}`)).json().case;
    expect([c.status, c.responsible, c.gaps]).toEqual(['Quotes under review', 'Ana (A)', 0]);
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    const ribbon = page.slice(page.indexOf('data-testid="ribbon"'), page.indexOf('data-testid="ribbon"') + 900).replace(/<[^>]+>/g, ' ');
    expect(ribbon).toContain('Quotes under review');
    expect(ribbon).toContain('gaps 0');
  });

  it('Cara\'s own page and view say so: status "Quote expired", "Validity ended at D2 12:00", no next action, nothing she can do [T2; contract 6.2 supplier status, 6.3]', async () => {
    const r = (await cara.get(`/api/cases/${CASE_1}`)).json();
    expect(r.case).toMatchObject({ status: 'Quote expired', nextAction: 'none', gaps: 0 });
    expect(r.can).toEqual({ submit: false, revise: false, withdraw: false });
    const page = await cara.get(`/cases/${CASE_1}`);
    expect(page.status).toBe(200);
    expect(page.body).toContain('Validity ended at D2 12:00');
    expect(page.body).not.toContain(`/cases/${CASE_1}/quote/withdraw`);
  });

  it('Cara\'s attempt to submit r2 → 409 "Quote expired", one denied audit event, no outbox, nothing written [T2; A15; contract 6.3 G-Validity]', async () => {
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => supplierAct(cara, 'quote.revise', C_FULL), 409, 'Quote expired', 'invalid_state');
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    expect((await t.sqlAdmin('select count(*)::int as n from quote_revisions r join quotes q on q.id = r.quote_id where q.supplier_org_id = $1', [ORG.C]))[0].n).toBe(1);
  });

  it('Cara cannot withdraw the expired quote → 409 "Quote expired" [contract 6.3 "any action on a quote whose … valid-until has passed"]', async () => {
    await expectOneDenied(t, () => supplierAct(cara, 'quote.withdraw', {}), 409, 'Quote expired', 'invalid_state');
    expect(await quoteStatus(t, ORG.C)).toBe('expired');
  });

  it('Cara cannot start a second quote with quote.submit → 409, still one quote for C [4.3 "One quote per invitation"; contract 6.2 "no quote yet"]', async () => {
    const r = await supplierAct(cara, 'quote.submit', C_FULL);
    expect(r.status).toBe(409);
    expect((await t.sqlAdmin('select count(*)::int as n from quotes where supplier_org_id = $1', [ORG.C]))[0].n).toBe(1);
  });

  it('before the quote deadline Ben\'s quote is untouched by C\'s expiry: he can still revise (D2 12:01) [T10; contract 6.2 quote.revise]', async () => {
    const r = await supplierAct(ben, 'quote.revise', { ...B_R2, freight: '119.00' });
    expect(r.status, r.body).toBe(200);
    expect(r.json().result.revisionNo).toBe(3);
  });

  it('at D2 17:00 (the quote deadline) nothing expires, since B is still valid; the deadline on the ribbon becomes decide-by D4 17:00 [contract 6.4; instruction Design "Ribbon"]', async () => {
    expect(await move(t, 'D2 17:00')).toEqual({ expired: 0, ok: 1, denied: 0, outbox: 1 });
    expect(await rfqStatus(t)).toBe('open');
    const body = await ana.get(`/api/cases/${CASE_1}`);
    expect(body.json().case.status).toBe('Quotes under review');
    expect(JSON.stringify(body.json().case.deadline)).toMatch(/D4 17:00|2027-01-08T17:00/);
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    const ribbon = page.slice(page.indexOf('data-testid="ribbon"'), page.indexOf('data-testid="ribbon"') + 900).replace(/<[^>]+>/g, ' ');
    expect(ribbon).toContain('D4 17:00');
    expect(ribbon).not.toContain('D2 17:00');
  });

  it('after the quote deadline a free revision by Ben → 409 "Quote deadline passed", one denied audit event, nothing written [T2; 3.3 G-Window; A11; contract 6.3]', async () => {
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => supplierAct(ben, 'quote.revise', { ...B_R2, freight: '110.00' }), 409, 'Quote deadline passed', 'invalid_state');
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    expect((await ben.get(`/api/cases/${CASE_1}`)).json().can.revise).toBe(false);
  });

  it('Ben\'s page says the quote deadline has passed and offers no revise form [instruction Task 9; contract 6.7]', async () => {
    const page = (await ben.get(`/cases/${CASE_1}`)).body;
    expect(page).toContain('Quote deadline passed');
    expect(page).not.toContain('name="do" value="revise"');
  });

  it('one minute before B\'s validity ends (D3 16:59) nothing expires [contract 6.4]', async () => {
    expect(await move(t, 'D3 16:59')).toEqual({ expired: 0, ok: 1, denied: 0, outbox: 1 });
    expect(await quoteStatus(t, ORG.B)).toBe('under_review');
    expect(await rfqStatus(t)).toBe('open');
  });

  it('at D3 17:00 Ben\'s quote expires and, with no valid quote left, the request expires too: two sweep audit events and two sweep outbox events, no actor [T2; 4.2; contract 6.4]', async () => {
    expect(await move(t, 'D3 17:00')).toEqual({ expired: 2, ok: 3, denied: 0, outbox: 3 });
    expect(await quoteStatus(t, ORG.B)).toBe('expired');
    expect(await rfqStatus(t)).toBe('expired');
    const au = await sweepAudit(t);
    expect(au.map((a: any) => a.action).sort()).toEqual(['quote.expire', 'quote.expire', 'rfq.expire']);
    for (const a of au) expect([a.result, a.actor_user_id, a.actor_org_id, a.reason_code]).toEqual(['ok', null, null, 'system.demo_clock']);
    expect((await sweepOutbox(t)).map((o: any) => o.type).sort()).toEqual(['quote.expired', 'quote.expired', 'rfq.expired']);
  });

  it('the case is "Expired": no responsible, next action "none", gaps 0, invitations closed, nothing the buyer can do [T2 "the request and the case become Expired"; contract 6.2 status table, 6.4]', async () => {
    const r = (await ana.get(`/api/cases/${CASE_1}`)).json();
    expect(r.case).toMatchObject({ status: 'Expired', responsible: '—', nextAction: 'none', gaps: 0 });
    expect(r.can).toMatchObject({ invite: false, revokeInvitation: false, cancelRfq: false, publishRfq: false, saveRfq: false });
    expect((await t.sqlAdmin('select status from invitations order by id')).map((i: any) => i.status)).toEqual(['closed', 'closed']);
    const rfq = (await ana.get(`/api/cases/${CASE_1}/rfq`)).json().rfq;
    expect(rfq.status).toBe('expired');
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    expect(page).toContain('Expired');
    expect(page).toContain('Validity ended at D3 17:00');
  });

  it('the control tower shows the case as Expired, with no price or term [instruction Task 9; contract 6.6]', async () => {
    const priya = await t.as('priya');
    const r = await priya.get('/api/tower/cases');
    expect(r.json().cases[0]).toMatchObject({ caseId: CASE_1, status: 'Expired', gaps: 0 });
    for (const s of ['49.80', '49.70', '50.10', '49750.20', '49650.30', 'in freight']) expect(r.body).not.toContain(s);
  });

  it('after the request expired every supplier action is refused 409 and nothing is written [contract 6.3 "The request is not open" / "Quote expired"]', async () => {
    const before = await m2Snapshot(t);
    for (const [c, action, payload] of [[ben, 'quote.revise', B_R2], [ben, 'quote.withdraw', {}], [cara, 'quote.revise', C_FULL]] as Array<[Client, string, any]>) {
      const r = await supplierAct(c, action, payload);
      expect(r.status, r.body).toBe(409);
      expect(['The request is not open', 'Quote expired']).toContain(r.json().error.message);
    }
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
  });

  it('after the request expired the buyer cannot invite, revoke or cancel → 409 [contract 6.2 "From" column]', async () => {
    const [inv] = await t.sqlAdmin('select id from invitations where supplier_org_id = $1', [ORG.B]);
    for (const [action, payload] of [['invitation.add', { supplierOrgId: ORG.D }], ['invitation.revoke', { invitationId: inv.id, reason: 'synthetic' }], ['rfq.cancel', { reason: 'synthetic' }]] as Array<[string, any]>) {
      const r = await buyerAct(t, ana, action, payload);
      expect(r.status, `${action}: ${r.body}`).toBe(409);
    }
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Expired');
  });

  it('a later clock move expires nothing twice [contract 6.4]', async () => {
    expect(await move(t, 'D4 17:01')).toEqual({ expired: 0, ok: 1, denied: 0, outbox: 1 });
    expect((await sweepAudit(t)).length).toBe(3);
  });
});

describe('T2 run 2: Ben valid until D5, so the request expires at decide-by D4 17:00 (no room)', () => {
  let t: TestApp; let ana: Client; let ben: Client;
  beforeAll(async () => {
    t = await createTestApp();
    ({ ana, ben } = await playStory(t, { benQuote: { ...B_R1, validUntil: 'D5' }, benR2Quote: { ...B_R2, validUntil: 'D5' } }));
  });
  afterAll(async () => { await t.close(); });

  it('Ben\'s validity is D5 00:00 [contract 6.1 "D5" = D5 00:00]', async () => {
    const q = (await ben.get(`/api/cases/${CASE_1}/quotes`)).json().quotes[0];
    expect(q.validUntil).toMatch(/^D5( 00:00)?$/);
    const rev = q.revisions.find((r: any) => r.state === 'current');
    expect(new Date(rev.validUntilAt).toISOString()).toBe(labelIso('D5'));
  });

  it('at D4 16:59 only Cara\'s quote has expired; the request is open and the case is still "Quotes under review" [T2; contract 6.4]', async () => {
    expect(await move(t, 'D4 16:59')).toEqual({ expired: 1, ok: 2, denied: 0, outbox: 2 });
    expect(await quoteStatus(t, ORG.C)).toBe('expired');
    expect(await quoteStatus(t, ORG.B)).toBe('under_review');
    expect(await rfqStatus(t)).toBe('open');
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Quotes under review');
  });

  it('at D4 17:00 (decide-by) the request expires although Ben\'s quote is still valid: one rfq.expire audit event and one rfq.expired outbox event, no actor [T2 second run; 4.2 "decide-by passed without a room"; contract 6.4]', async () => {
    const m = await move(t, 'D4 17:00');
    expect(await rfqStatus(t)).toBe('expired');
    const au = await sweepAudit(t);
    expect(au.filter((a: any) => a.action === 'rfq.expire')).toEqual([{ action: 'rfq.expire', result: 'ok', actor_user_id: null, actor_org_id: null, reason_code: 'system.demo_clock', case_id: CASE_1 }]);
    expect((await sweepOutbox(t)).filter((o: any) => o.type === 'rfq.expired').length).toBe(1);
    // each thing the sweep expired has one audit and one outbox event, next to the clock move's own
    expect(m.expired).toBeGreaterThanOrEqual(1);
    expect([m.ok, m.outbox, m.denied]).toEqual([m.expired + 1, m.expired + 1, 0]);
  });

  it('the case is "Expired" for the buyer and the tower; invitations are closed [contract 6.2, 6.4]', async () => {
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Expired', responsible: '—', nextAction: 'none', gaps: 0 });
    expect((await t.sqlAdmin('select status from invitations order by id')).map((i: any) => i.status)).toEqual(['closed', 'closed']);
    expect((await t.sqlOperator('select status from case_metadata'))[0].status).toBe('Expired');
  });

  it('Ben\'s still-valid quote can no longer be revised or withdrawn → 409 "The request is not open"; his view has no next action [contract 6.3, 6.2 supplier status]', async () => {
    await expectOneDenied(t, () => supplierAct(ben, 'quote.revise', { ...B_R2, validUntil: 'D5' }), 409, 'The request is not open', 'invalid_state');
    await expectOneDenied(t, () => supplierAct(ben, 'quote.withdraw', {}), 409, 'The request is not open', 'invalid_state');
    const v = (await ben.get(`/api/cases/${CASE_1}`)).json();
    expect(v.case.nextAction).toBe('none');
    expect(v.can).toEqual({ submit: false, revise: false, withdraw: false });
  });
});

describe('T2 the sweep in other situations', () => {
  it('a request nobody quoted on expires at the quote deadline (D2 17:00): one rfq.expire, case "Expired" [4.4 "RFQ expired if none is left after it"; contract 6.4]', async () => {
    const t = await createTestApp();
    try {
      const { ana } = await publishLot(t);
      expect(await move(t, 'D2 16:59')).toEqual({ expired: 0, ok: 1, denied: 0, outbox: 1 });
      expect((await ana.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Request issued');
      expect(await move(t, 'D2 17:00')).toEqual({ expired: 1, ok: 2, denied: 0, outbox: 2 });
      expect(await rfqStatus(t)).toBe('expired');
      expect((await ana.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Expired');
      expect((await sweepAudit(t)).map((a: any) => a.action)).toEqual(['rfq.expire']);
      const ben = await t.as('ben');
      const r = await supplierAct(ben, 'quote.submit', B_R1);
      expect(r.status).toBe(409);
      expect(await quoteStatus(t, ORG.B)).toBeUndefined();
    } finally { await t.close(); }
  });

  it('one long clock move (D1 11:30 → D6) expires both quotes and the request in the same step: three sweep events, each once [contract 6.4 "For each expired quote and request"]', async () => {
    const t = await createTestApp();
    try {
      await playStory(t);
      expect(await move(t, 'D6')).toEqual({ expired: 3, ok: 4, denied: 0, outbox: 4 });
      expect((await sweepAudit(t)).map((a: any) => a.action).sort()).toEqual(['quote.expire', 'quote.expire', 'rfq.expire']);
      expect((await sweepOutbox(t)).map((o: any) => o.type).sort()).toEqual(['quote.expired', 'quote.expired', 'rfq.expired']);
      expect([await quoteStatus(t, ORG.B), await quoteStatus(t, ORG.C), await rfqStatus(t)]).toEqual(['expired', 'expired', 'expired']);
    } finally { await t.close(); }
  });

  it('a draft request does not expire: a Draft case stays Draft when the clock passes its deadlines [contract 6.4 "every open request"]', async () => {
    const t = await createTestApp();
    try {
      const ana = await t.as('ana');
      expect((await ana.post('/api/actions', { action: 'case.open', payload: {} })).status).toBe(200);
      const { LOT } = await import('./m2-helpers.js');
      expect((await ana.post('/api/actions', { action: 'rfq.save', caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, invitees: [ORG.B] } })).status).toBe(200);
      expect(await move(t, 'D5')).toEqual({ expired: 0, ok: 1, denied: 0, outbox: 1 });
      expect((await ana.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Draft');
      // publishing now is refused: the quote deadline must be after the clock
      const r = await ana.post('/api/actions', { action: 'rfq.publish', caseId: CASE_1, expectedVersion: 2, payload: { ...LOT, invitees: [ORG.B] } });
      expect(r.status).toBe(422);
    } finally { await t.close(); }
  });
});
