// T25 suspended supplier organization and T26 invite rules (design review part 5.1 T25, T26; 3.3 G-Eligibility
// "Supplier organization not active", G-Window; 4.1 "See invitation list: own invitation only"; 4.3 "Approved orgs only",
// "Invite before the quote deadline", "One invitation per supplier"; instruction Start from, Working means 2 and 4,
// Output T25 and T26; contract 6.2 rfq.publish / invitation.add / org.suspend / org.reinstate, 6.3 gates, 6.6).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { expectError, ALL_PERSONAS } from './helpers.js';
import { CASE_1, ORG, ORG_NAME, LOT, B_R1, B_R2, C_R1, act, ok, moveClockTo, publishLot, openCase, buyerAct, supplierAct, expectOneOk, expectOneDenied, expectDbRefuses, m2Snapshot } from './m2-helpers.js';

const orgStatus = async (t: TestApp, id: string) => (await t.sqlAdmin('select status from organizations where id = $1', [id]))[0].status;
const suspend = (c: Client, orgId: string, reason = 'synthetic test: review pending') => act(c, 'org.suspend', { payload: { orgId, reason } });
const reinstate = (c: Client, orgId: string, reason = 'synthetic test: review closed') => act(c, 'org.reinstate', { payload: { orgId, reason } });

describe('T25 supplier organization suspended', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client; let priya: Client;
  beforeAll(async () => {
    t = await createTestApp();
    ({ ana } = await publishLot(t));
    ben = await t.as('ben'); cara = await t.as('cara'); priya = await t.as('priya');
    await ok(supplierAct(ben, 'quote.submit', B_R1)); // B has quoted; C has not
  });
  afterAll(async () => { await t.close(); });

  it('org.suspend needs a reason (422) and a trading organization (the platform organization is refused) [contract 6.2 org.suspend]', async () => {
    await expectOneDenied(t, () => act(priya, 'org.suspend', { payload: { orgId: ORG.B } }), 422, undefined, 'invalid_input');
    await expectOneDenied(t, () => suspend(priya, ORG.B, ''), 422, undefined, 'invalid_input');
    const r = await suspend(priya, ORG.P);
    expect([404, 409, 422]).toContain(r.status);
    expect(await orgStatus(t, ORG.P)).toBe('approved');
    expect(await orgStatus(t, ORG.B)).toBe('approved');
  });

  it('Priya suspends Quillstone (B) and Velmora (C): each 200 with one audit and one org.suspended outbox event [T25; contract 6.2 org.suspend]', async () => {
    const r = (await expectOneOk(t, () => suspend(priya, ORG.B), 'org.suspend', 'org.suspended', 'priya')).json();
    expect(r.result).toEqual({ orgId: ORG.B, status: 'suspended' });
    await expectOneOk(t, () => suspend(priya, ORG.C), 'org.suspend', 'org.suspended', 'priya');
    expect([await orgStatus(t, ORG.B), await orgStatus(t, ORG.C)]).toEqual(['suspended', 'suspended']);
    await expectOneDenied(t, () => suspend(priya, ORG.B), 409); // already suspended
  });

  it('the outbox and the operator views carry no reason text [contract 6.6 "no price, term, reason or payload"; data model outbox]', async () => {
    const [o] = await t.sqlAdmin(`select payload from outbox_events where type = 'org.suspended' order by seq desc limit 1`);
    expect(JSON.stringify(o.payload ?? {})).not.toContain('review pending');
    const r = await priya.get('/api/tower/orgs');
    expect(r.status).toBe(200);
    expect(r.json().organizations.find((x: any) => x.id === ORG.B)).toEqual({ id: ORG.B, letter: 'B', name: ORG_NAME.B, status: 'suspended' });
    expect(r.body).not.toContain('review pending');
    expect((await priya.get('/api/tower/audit')).body).not.toContain('review pending');
  });

  it('Ben\'s revision is refused → 409 "Supplier organization not active": one denied audit event, no outbox, nothing written [T25 "its submit refused"; 3.3 G-Eligibility; contract 6.3]', async () => {
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => supplierAct(ben, 'quote.revise', B_R2), 409, 'Supplier organization not active', 'invalid_state');
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
  });

  it('Ben\'s withdraw is refused the same way [contract 6.3 "any quote action by a member of a suspended org"]', async () => {
    await expectOneDenied(t, () => supplierAct(ben, 'quote.withdraw', {}), 409, 'Supplier organization not active', 'invalid_state');
    expect((await t.sqlAdmin('select status from quotes where supplier_org_id = $1', [ORG.B]))[0].status).toBe('under_review');
  });

  it('Cara\'s first submit is refused → 409 "Supplier organization not active", no quote row [T25]', async () => {
    await expectOneDenied(t, () => supplierAct(cara, 'quote.submit', C_R1), 409, 'Supplier organization not active', 'invalid_state');
    expect((await t.sqlAdmin('select count(*)::int as n from quotes where supplier_org_id = $1', [ORG.C]))[0].n).toBe(0);
  });

  it('members of the suspended organization stay signed in and can read, but hold no permission: can{} all false [contract 6.3 "members stay signed in and can read"]', async () => {
    const r = await ben.get(`/api/cases/${CASE_1}`);
    expect(r.status).toBe(200);
    expect(r.json().can).toEqual({ submit: false, revise: false, withdraw: false });
    expect((await ben.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.length).toBe(1);
    const page = await ben.get(`/cases/${CASE_1}`);
    expect(page.status).toBe(200);
    expect(page.body).toContain('Supplier organization not active');
  });

  it('the buyer\'s label for B says "Supplier organization not active", in the API and on the page [T25 "its quote shows that reason to the buyer"; contract 6.6 label]', async () => {
    const b = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((q: any) => q.supplierOrgId === ORG.B);
    expect(b.label).toBe('Supplier organization not active');
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    const at = page.indexOf('data-testid="quote-block-B"');
    expect(at).toBeGreaterThan(-1);
    const next = page.indexOf('data-testid="quote-block-', at + 10);
    expect(page.slice(at, next > at ? next : undefined)).toContain('Supplier organization not active');
  });

  it('the database trigger refuses a revision row for a suspended organization (second layer) [4.3 "Approved orgs only: trigger on … quote_revisions insert"]', async () => {
    const [rev] = await t.sqlAdmin('select * from quote_revisions limit 1');
    await expectDbRefuses(t, `insert into quote_revisions (id, quote_id, revision_no, rfq_id, currency, price_basis, unit_price, goods_total, freight, insurance, tax_status, valid_until, submitted_at, submitted_by)
      values (gen_random_uuid(), $1, 2, $2, 'SYN', 'per fine gram', 49.80, 49750.20, 120.00, 'in freight', 'excluded', $3, now_demo(), $4)`, [rev.quote_id, rev.rfq_id, rev.valid_until, rev.submitted_by]);
    expect((await t.sqlAdmin('select count(*)::int as n from quote_revisions'))[0].n).toBe(1);
  });

  it('Priya reinstates B: one audit, one org.reinstated outbox event; reinstating an approved organization → 409 [contract 6.2 org.reinstate]', async () => {
    await expectOneDenied(t, () => act(priya, 'org.reinstate', { payload: { orgId: ORG.B } }), 422, undefined, 'invalid_input');
    const r = (await expectOneOk(t, () => reinstate(priya, ORG.B), 'org.reinstate', 'org.reinstated', 'priya')).json();
    expect(r.result).toEqual({ orgId: ORG.B, status: 'approved' });
    await expectOneDenied(t, () => reinstate(priya, ORG.B), 409);
    await expectOneDenied(t, () => reinstate(priya, ORG.D), 409);
  });

  it('after the reinstatement Ben\'s revision works again and the buyer\'s label is gone; C is still refused [T25 "reinstate makes it work again"]', async () => {
    const r = await ok(supplierAct(ben, 'quote.revise', B_R2));
    expect(r.result).toMatchObject({ revisionNo: 2, goodsTotal: '49750.20' });
    const b = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((q: any) => q.supplierOrgId === ORG.B);
    expect(b.label ?? '').not.toContain('not active');
    await expectOneDenied(t, () => supplierAct(cara, 'quote.submit', C_R1), 409, 'Supplier organization not active', 'invalid_state');
    expect((await reinstate(priya, ORG.C)).status).toBe(200);
    expect((await ok(supplierAct(cara, 'quote.submit', C_R1))).result.goodsTotal).toBe('49650.30');
  });

  it('only the operator reads the organization list: GET /api/tower/orgs is 404 for everyone else [contract 6.6]', async () => {
    for (const p of ALL_PERSONAS.filter((x) => x !== 'priya')) expectError(await (await t.as(p)).get('/api/tower/orgs'), 404, 'not_found');
  });
});

describe('T26 invite rules: who can be invited, and when', () => {
  let t: TestApp; let ana: Client; let priya: Client;
  beforeAll(async () => { t = await createTestApp(); ana = await openCase(t); priya = await t.as('priya'); });
  afterAll(async () => { await t.close(); });

  const publish = (invitees: unknown, over: Record<string, unknown> = {}) => buyerAct(t, ana, 'rfq.publish', { ...LOT, ...over, invitees });

  async function refusedPublish(invitees: unknown, status: number, message?: string, over: Record<string, unknown> = {}) {
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => publish(invitees, over), status, message);
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Draft');
  }

  it('publishing with no invitee → 422 [contract 6.2 rfq.publish "invitees ≥ 1"]', async () => { await refusedPublish([], 422); });
  it('inviting the platform organization → 422 [T26 "only approved organizations"; contract 6.2 "a platform org … → 422"]', async () => { await refusedPublish([ORG.B, ORG.P], 422); });
  it('inviting the buyer\'s own organization → 422 [contract 6.2 "the buyer\'s own org"]', async () => { await refusedPublish([ORG.A], 422); });
  it('inviting an unknown organization id → 422 [contract 6.2 "an unknown id"]', async () => { await refusedPublish([ORG.B, '00000000-0000-4000-8000-00000000dead'], 422); });
  it('delivery from after delivery to → 422 [contract 6.2 request rules]', async () => { await refusedPublish([ORG.B], 422, undefined, { deliveryFrom: 'D9', deliveryTo: 'D5' }); });
  it('quote deadline not before decide-by → 422 [contract 6.2 request rules]', async () => { await refusedPublish([ORG.B], 422, undefined, { quoteDeadline: 'D4 17:00', decideBy: 'D4 17:00' }); });
  it('a quote deadline that is not after the clock → 422 [contract 6.2 rfq.publish "quote deadline must be after the clock"]', async () => { await refusedPublish([ORG.B], 422, undefined, { quoteDeadline: 'D0 09:00' }); });

  it('inviting a suspended organization → 409 "Supplier organization not active"; nothing written [T26 "only approved"; 3.3 G-Eligibility; contract 6.2]', async () => {
    expect((await suspend(priya, ORG.C)).status).toBe(200);
    await refusedPublish([ORG.B, ORG.C], 409, 'Supplier organization not active');
    expect((await reinstate(priya, ORG.C)).status).toBe(200);
  });

  it('a saved draft is not an invitation: with B and C ticked, no invitation or supplier assignment exists and Ben and Cara see nothing [contract 6.2 rfq.save; 6.6 "404 while the request is a draft"]', async () => {
    const r = await ok(buyerAct(t, ana, 'rfq.save', { ...LOT, invitees: [ORG.B, ORG.C] }));
    expect(r.result.rfqStatus).toBe('draft');
    expect((await t.sqlAdmin('select count(*)::int as n from invitations'))[0].n).toBe(0);
    expect((await t.sqlAdmin(`select count(*)::int as n from case_assignments where role = 'supplier'`))[0].n).toBe(0);
    expect((await ana.get(`/api/cases/${CASE_1}/rfq`)).json().draftInvitees.sort()).toEqual([ORG.B, ORG.C].sort());
    for (const p of ['ben', 'cara'] as const) {
      const c = await t.as(p);
      expect((await c.get('/api/cases')).json()).toEqual({ cases: [] });
      expectError(await c.get(`/api/cases/${CASE_1}`), 404, 'not_found');
      expectError(await c.get(`/api/cases/${CASE_1}/rfq`), 404, 'not_found');
      expect(await t.sqlAs(p, 'select * from rfqs')).toEqual([]);
      expect(await t.sqlAs(p, 'select * from rfq_draft_invitees')).toEqual([]);
    }
  });

  it('the draft page shows the approved supplier organizations to tick and the supplier preview, "Never the invite list" [instruction Design "Request form"; Task 2]', async () => {
    const html = (await ana.get(`/cases/${CASE_1}`)).body;
    const page = html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    for (const n of [ORG_NAME.B, ORG_NAME.C, ORG_NAME.D]) expect(page).toContain(n);
    for (const id of [ORG.B, ORG.C, ORG.D]) expect(html).toContain(`name="invitees" value="${id}"`);
    for (const id of [ORG.P, ORG.A]) expect(html).not.toContain(`name="invitees" value="${id}"`); // approved trading orgs only, not the buyer's own
    expect(page).toContain('Preview as supplier');
    expect(page).toContain('Never the invite list');
    expect(page).toContain('Publish to 2 suppliers as Ardent Vale Bullion (A)');
    expect(page).toContain('Save draft');
  });

  it('publishing to B and C: one invitation each, one assignment each for Ben and Cara only (never Bo, Bea or Dev), ticks emptied [T26; instruction Start from; contract 6.2 rfq.publish]', async () => {
    const v = (await ana.get(`/api/cases/${CASE_1}`)).json().case.version;
    const r = (await expectOneOk(t, () => publish([ORG.B, ORG.C]), 'rfq.publish', 'rfq.published', 'ana')).json();
    expect(r).toMatchObject({ ok: true, caseId: CASE_1, caseVersion: v + 1 });
    expect(r.result).toMatchObject({ status: 'Request issued', number: 'RFQ-0001', rfqStatus: 'open', fineG: '999.000' });
    expect(r.result.invitations.map((i: any) => i.supplierOrgId).sort()).toEqual([ORG.B, ORG.C].sort());
    expect(await t.sqlAdmin('select supplier_org_id, status from invitations order by supplier_org_id')).toEqual([{ supplier_org_id: ORG.B, status: 'active' }, { supplier_org_id: ORG.C, status: 'active' }]);
    const asg = await t.sqlAdmin(`select user_id, org_id, role, status, permissions from case_assignments where case_id = $1 order by org_id`, [CASE_1]);
    expect(asg.map((a: any) => [a.user_id, a.org_id, a.role, a.status, [...a.permissions].sort().join(',')])).toEqual([
      [t.personas.ana.userId, ORG.A, 'buyer', 'active', 'case.cancel,case.view,rfq.manage'],
      [t.personas.ben.userId, ORG.B, 'supplier', 'active', 'case.view,quote.submit'],
      [t.personas.cara.userId, ORG.C, 'supplier', 'active', 'case.view,quote.submit'],
    ]);
    expect((await t.sqlAdmin('select count(*)::int as n from rfq_draft_invitees'))[0].n).toBe(0);
  });

  it('Ana\'s ribbon reads "Request issued · Invited suppliers · Submit your quote · D2 17:00 · v[n] · gaps 0" [instruction Task 2; contract 6.2 status table]', async () => {
    const c = (await ana.get(`/api/cases/${CASE_1}`)).json().case;
    expect(c).toMatchObject({ status: 'Request issued', responsible: 'Invited suppliers', nextAction: 'Submit your quote', gaps: 0 });
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    const at = page.indexOf('data-testid="ribbon"');
    const ribbon = page.slice(at, at + 1200).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(ribbon).toMatch(new RegExp(`PMGT-2027-001 · Request issued · Invited suppliers · Submit your quote · D2 17:00 · v${c.version} · gaps 0`));
  });

  it('the published request is read-only for the buyer: rfq.save and a second rfq.publish → 409 [contract 6.2 "From: case Draft"]', async () => {
    await expectOneDenied(t, () => buyerAct(t, ana, 'rfq.save', { ...LOT, grossG: '2000.000', invitees: [] }), 409);
    await expectOneDenied(t, () => publish([ORG.B, ORG.C]), 409);
    expect((await ana.get(`/api/cases/${CASE_1}/rfq`)).json().rfq.grossG).toBe('1000.000');
  });

  for (const [p, mine, others] of [['ben', 'B', ['C', 'D']], ['cara', 'C', ['B', 'D']]] as Array<['ben' | 'cara', 'B' | 'C', Array<'B' | 'C' | 'D'>]>) {
    it(`${p} sees the case as "Invited to quote · ${p === 'ben' ? 'Ben' : 'Cara'} (you) · Submit your quote", with the own invitation only: no list, no other name, never D [T26 "B and C never see each other's invitation; D never visible"; contract 6.2 supplier view, 6.6]`, async () => {
      const c = await t.as(p);
      const view = (await c.get(`/api/cases/${CASE_1}`)).json();
      expect(view.role).toBe('supplier');
      expect(view.case).toMatchObject({ status: 'Invited to quote', responsible: `${p === 'ben' ? 'Ben' : 'Cara'} (you)`, nextAction: 'Submit your quote', gaps: 0 });
      expect(view.can).toEqual({ submit: true, revise: false, withdraw: false });
      const rfq = await c.get(`/api/cases/${CASE_1}/rfq`);
      expect(rfq.json()).not.toHaveProperty('invitations');
      expect(rfq.json()).not.toHaveProperty('draftInvitees');
      expect(rfq.json().invitation.status).toBe('active');
      const desk = await c.get('/desk');
      expect(desk.body).toContain('Invited to quote');
      const page = await c.get(`/cases/${CASE_1}`);
      expect(page.status).toBe(200);
      expect(page.body).toContain('Ardent Vale Bullion');
      for (const body of [rfq.body, desk.body, page.body, (await c.get('/api/cases')).body, (await c.get(`/api/cases/${CASE_1}/events`)).body, (await c.get(`/api/cases/${CASE_1}/audit`)).body]) {
        for (const o of others) { expect(body).not.toContain(ORG_NAME[o]); expect(body).not.toContain(ORG[o]); }
        expect(body).not.toContain('Invited suppliers');
      }
      const inv = await t.sqlAs(p, 'select supplier_org_id from invitations');
      expect(inv).toEqual([{ supplier_org_id: ORG[mine] }]);
      expect(await t.sqlAs(p, 'select * from case_assignments where org_id <> $1', [ORG[mine]])).toEqual([]);
    });
  }

  it('Dev (D, approved, not invited) sees nothing of the published request [instruction Start from "Dev … sees nothing"; T26]', async () => {
    const dev = await t.as('dev');
    expect((await dev.get('/api/cases')).json()).toEqual({ cases: [] });
    expectError(await dev.get(`/api/cases/${CASE_1}/rfq`), 404, 'not_found');
    expect(await t.sqlAs('dev', 'select * from invitations')).toEqual([]);
    expect(await t.sqlAs('dev', 'select * from rfqs')).toEqual([]);
  });

  it('one invitation per supplier: inviting B again → 409, still one row; the database UNIQUE refuses a second row too [T26; 4.3 UNIQUE (rfq_id, supplier_org_id)]', async () => {
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => buyerAct(t, ana, 'invitation.add', { supplierOrgId: ORG.B }), 409);
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    const [inv] = await t.sqlAdmin('select * from invitations where supplier_org_id = $1', [ORG.B]);
    await expectDbRefuses(t, `insert into invitations (id, rfq_id, case_id, supplier_org_id, status, version, invited_at, invited_by) values (gen_random_uuid(), $1, $2, $3, 'active', 1, now_demo(), $4)`, [inv.rfq_id, inv.case_id, ORG.B, inv.invited_by]);
    expect((await t.sqlAdmin('select count(*)::int as n from invitations where supplier_org_id = $1', [ORG.B]))[0].n).toBe(1);
  });

  it('invitation.add refuses the platform organization, the buyer\'s own and an unknown id (422) and a suspended one (409 "Supplier organization not active") [T26 "only approved organizations"; contract 6.2]', async () => {
    for (const id of [ORG.P, ORG.A, '00000000-0000-4000-8000-00000000dead']) await expectOneDenied(t, () => buyerAct(t, ana, 'invitation.add', { supplierOrgId: id }), 422);
    expect((await suspend(priya, ORG.D)).status).toBe(200);
    await expectOneDenied(t, () => buyerAct(t, ana, 'invitation.add', { supplierOrgId: ORG.D }), 409, 'Supplier organization not active');
    const [inv] = await t.sqlAdmin('select * from invitations where supplier_org_id = $1', [ORG.B]);
    // second layer: the insert trigger refuses a suspended organization
    await expectDbRefuses(t, `insert into invitations (id, rfq_id, case_id, supplier_org_id, status, version, invited_at, invited_by) values (gen_random_uuid(), $1, $2, $3, 'active', 1, now_demo(), $4)`, [inv.rfq_id, inv.case_id, ORG.D, inv.invited_by]);
    expect((await t.sqlAdmin('select count(*)::int as n from invitations'))[0].n).toBe(2);
    expect((await reinstate(priya, ORG.D)).status).toBe(200);
  });

  it('before the deadline Ana invites D: one audit, one invitation.created outbox event, Dev gets his assignment and sees "Invited to quote"; B and C still do not see D [contract 6.2 invitation.add; T26]', async () => {
    const v = (await ana.get(`/api/cases/${CASE_1}`)).json().case.version;
    const r = (await expectOneOk(t, () => buyerAct(t, ana, 'invitation.add', { supplierOrgId: ORG.D }), 'invitation.add', 'invitation.created', 'ana')).json();
    expect(r.caseVersion).toBe(v + 1);
    expect(typeof r.result.invitationId).toBe('string');
    const dev = await t.as('dev');
    expect((await dev.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Invited to quote', responsible: 'Dev (you)' });
    expect(await t.sqlAdmin(`select user_id, role, status from case_assignments where org_id = $1`, [ORG.D])).toEqual([{ user_id: t.personas.dev.userId, role: 'supplier', status: 'active' }]);
    for (const p of ['ben', 'cara'] as const) {
      const c = await t.as(p);
      for (const path of [`/api/cases/${CASE_1}/rfq`, `/api/cases/${CASE_1}/events`, `/cases/${CASE_1}`, '/desk']) {
        const body = (await c.get(path)).body;
        expect(body, `${p} ${path}`).not.toContain(ORG_NAME.D);
        expect(body, `${p} ${path}`).not.toContain(ORG.D);
        expect(body, `${p} ${path}`).not.toContain(r.result.invitationId);
      }
      expect(await t.sqlAs(p, 'select * from outbox_events where supplier_org_id = $1', [ORG.D])).toEqual([]);
    }
    const list = (await ana.get(`/api/cases/${CASE_1}/rfq`)).json().invitations;
    expect(list.map((i: any) => i.supplierOrgId).sort()).toEqual([ORG.B, ORG.C, ORG.D].sort());
  });
});

describe('T26 no invitation after the quote deadline', () => {
  let t: TestApp; let ana: Client;
  beforeAll(async () => {
    t = await createTestApp();
    ({ ana } = await publishLot(t, [ORG.B]));
    await ok(supplierAct(await t.as('ben'), 'quote.submit', B_R1)); // a live quote keeps the request open after the deadline
  });
  afterAll(async () => { await t.close(); });

  it('one minute before the deadline (D2 16:59) Ana can still invite C [T26; 4.3 "now_demo() < quote_deadline"]', async () => {
    await moveClockTo(t, 'D2 16:59');
    expect((await buyerAct(t, ana, 'invitation.add', { supplierOrgId: ORG.C })).status).toBe(200);
  });

  it('at D2 17:00 inviting D → 409 "Quote deadline passed": one denied audit event, no invitation, no assignment for Dev [T26 "none after the quote deadline"; 3.3 G-Window; contract 6.2]', async () => {
    await moveClockTo(t, 'D2 17:00');
    expect((await t.sqlAdmin('select status from rfqs'))[0].status).toBe('open');
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => buyerAct(t, ana, 'invitation.add', { supplierOrgId: ORG.D }), 409, 'Quote deadline passed', 'invalid_state');
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    expectError(await (await t.as('dev')).get(`/api/cases/${CASE_1}`), 404, 'not_found');
  });

  it('after the deadline the invite button and can.invite agree (both off, or both on) [T13 "the buttons shown match can{}"; instruction Working means 2]', async () => {
    const can = (await ana.get(`/api/cases/${CASE_1}`)).json().can;
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    expect({ button: page.includes(`action="/cases/${CASE_1}/invitations"`), can: can.invite }).toEqual({ button: can.invite, can: can.invite });
    expect(page).toContain('Quote deadline passed');
  });

  it('the database trigger refuses an invitation row after the deadline (second layer) [4.3 "Invite before the quote deadline"]', async () => {
    const [inv] = await t.sqlAdmin('select * from invitations where supplier_org_id = $1', [ORG.B]);
    await expectDbRefuses(t, `insert into invitations (id, rfq_id, case_id, supplier_org_id, status, version, invited_at, invited_by) values (gen_random_uuid(), $1, $2, $3, 'active', 1, now_demo(), $4)`, [inv.rfq_id, inv.case_id, ORG.D, inv.invited_by]);
    expect((await t.sqlAdmin('select count(*)::int as n from invitations where supplier_org_id = $1', [ORG.D]))[0].n).toBe(0);
  });
});

describe('T26 the invitation insert used above is a valid row when the rules are met (so the refusals are the rules, not a malformed statement)', () => {
  it('the same INSERT for D succeeds before the deadline with D approved, and is refused once D is suspended [4.3 "Approved orgs only"]', async () => {
    const t = await createTestApp();
    try {
      await publishLot(t, [ORG.B]);
      const priya = await t.as('priya');
      const [inv] = await t.sqlAdmin('select * from invitations where supplier_org_id = $1', [ORG.B]);
      const sql = `insert into invitations (id, rfq_id, case_id, supplier_org_id, status, version, invited_at, invited_by) values (gen_random_uuid(), $1, $2, $3, 'active', 1, now_demo(), $4)`;
      expect((await suspend(priya, ORG.D)).status).toBe(200);
      await expectDbRefuses(t, sql, [inv.rfq_id, inv.case_id, ORG.D, inv.invited_by]);
      expect((await reinstate(priya, ORG.D)).status).toBe(200);
      await t.sqlAdmin(sql, [inv.rfq_id, inv.case_id, ORG.D, inv.invited_by]);
      expect((await t.sqlAdmin('select count(*)::int as n from invitations where supplier_org_id = $1', [ORG.D]))[0].n).toBe(1);
    } finally { await t.close(); }
  });
});
