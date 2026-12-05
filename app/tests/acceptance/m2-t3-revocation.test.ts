// T3 revoked access, the m2 parts (a) and (b) (design review part 5.1 T3; 3.3 G-Eligibility "Invitation revoked" · 404;
// 4.1 "Revoked person: 404", "Revoke invitation: own RFQ"; 4.2 invitation "Revoked is final"; 4.4 `invitation.revoked`,
// `membership.revoked`; BLUEPRINT ch. 3 "recheck on every read, write"; instruction Task 8, Output T3; contract 2.1
// membership.revoke, 4 "revoked member", 6.2 invitation.revoke, 6.3 G-Eligibility). Parts (c) and (d) need the room (m4).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { expectError } from './helpers.js';
import { CASE_1, ORG, ORG_NAME, C_FULL, B_R2, act, playStory, buyerAct, supplierAct, expectOneOk, expectOneDenied, m2Snapshot } from './m2-helpers.js';

describe('T3 (a) Ana revokes Velmora\'s (C) invitation', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client;
  let invC = ''; let invB = '';
  let cIds = { quote: '', revisions: [] as string[], gaps: [] as string[] };
  let caraInvVersion = 0;

  beforeAll(async () => {
    t = await createTestApp();
    ({ ana, ben, cara, invB, invC } = await playStory(t));
    const c = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((q: any) => q.supplierOrgId === ORG.C);
    cIds = { quote: c.id, revisions: c.revisions.map((r: any) => r.id), gaps: c.revisions.flatMap((r: any) => r.gaps.map((g: any) => g.id)) };
    caraInvVersion = (await cara.get(`/api/cases/${CASE_1}`)).json().case.version;
  });
  afterAll(async () => { await t.close(); });

  it('before: Cara reads her case and quote (so the 404s below come from the revocation) [contract 6.6]', async () => {
    expect((await cara.get(`/api/cases/${CASE_1}`)).status).toBe(200);
    expect((await cara.get(`/api/quotes/${cIds.quote}`)).status).toBe(200);
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Quotes under review', gaps: 3 });
  });

  it('a revoke without a reason → 422, nothing changes [instruction Task 8 "with a reason"; contract 6.2 reason 1–500]', async () => {
    const before = await m2Snapshot(t);
    await expectOneDenied(t, () => buyerAct(t, ana, 'invitation.revoke', { invitationId: invC }), 422, undefined, 'invalid_input');
    await expectOneDenied(t, () => buyerAct(t, ana, 'invitation.revoke', { invitationId: invC, reason: '' }), 422, undefined, 'invalid_input');
    await expectOneDenied(t, () => buyerAct(t, ana, 'invitation.revoke', { invitationId: invC, reason: 'x'.repeat(501) }), 422, undefined, 'invalid_input');
    const after = await m2Snapshot(t);
    expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
  });

  it('Ana revokes C\'s invitation with a reason: 200, one audit and one invitation.revoked outbox event; invitation and Cara\'s assignment revoked in the same step [T3 (a); contract 6.2 invitation.revoke]', async () => {
    const v = (await ana.get(`/api/cases/${CASE_1}`)).json().case.version;
    const r = await expectOneOk(t, () => buyerAct(t, ana, 'invitation.revoke', { invitationId: invC, reason: 'synthetic test: invitation withdrawn' }), 'invitation.revoke', 'invitation.revoked', 'ana');
    expect(r.json()).toMatchObject({ ok: true, caseId: CASE_1, caseVersion: v + 1 });
    expect(r.json().result.invitationStatus).toBe('revoked');
    const [inv] = await t.sqlAdmin('select status, revoke_reason from invitations where id = $1', [invC]);
    expect(inv).toEqual({ status: 'revoked', revoke_reason: 'synthetic test: invitation withdrawn' });
    const asg = await t.sqlAdmin('select user_id, status from case_assignments where case_id = $1 and org_id = $2', [CASE_1, ORG.C]);
    expect(asg).toEqual([{ user_id: t.personas.cara.userId, status: 'revoked' }]);
  });

  for (const path of ['', '/rfq', '/quotes', '/audit', '/events']) {
    it(`Cara's next request GET /api/cases/:id${path} → 404 with only the error object [T3 (a) "Cara's next request → 404"; contract 6.3 G-Eligibility]`, async () => {
      expectError(await cara.get(`/api/cases/${CASE_1}${path}`), 404, 'not_found');
    });
  }

  it('Cara\'s next click on the case page gives "not found" with no lot or quote data [instruction Task 8]', async () => {
    const r = await cara.get(`/cases/${CASE_1}`);
    expect(r.status).toBe(404);
    for (const s of ['Gold bars', 'Region North', '999.000', '49.70', '49,650.30', ORG_NAME.A, 'Invitation revoked']) expect(r.body).not.toContain(s);
  });

  it('Cara\'s own quote, revision and gap ids → 404 now [T3 (a); 4.3 RLS "invitation not revoked"]', async () => {
    expectError(await cara.get(`/api/quotes/${cIds.quote}`), 404, 'not_found');
    for (const id of cIds.revisions) expectError(await cara.get(`/api/revisions/${id}`), 404, 'not_found');
    for (const id of cIds.gaps) expectError(await cara.get(`/api/gaps/${id}`), 404, 'not_found');
  });

  it('Cara\'s case list and desk are empty; she is still signed in (her membership is not touched) [contract 6.6 "cases with a non-revoked invitation"]', async () => {
    expect((await cara.get('/api/cases')).json()).toEqual({ cases: [] });
    const desk = await cara.get('/desk');
    expect(desk.status).toBe(200);
    expect(desk.body).not.toContain(CASE_1);
    expect((await cara.get('/api/me')).status).toBe(200);
  });

  for (const [action, payload] of [['quote.revise', C_FULL], ['quote.withdraw', {}], ['quote.submit', C_FULL]] as Array<[string, any]>) {
    it(`Cara's ${action} → 404 (not "Invitation revoked"), one denied audit event, nothing written [T3 (a); contract 6.3 "the supplier herself gets 404"]`, async () => {
      const before = await m2Snapshot(t);
      const r = await expectOneDenied(t, () => act(cara, action, { caseId: CASE_1, expectedVersion: caraInvVersion, payload }), 404, 'Not found', 'not_found');
      expect(r.body).not.toContain('revoked');
      const after = await m2Snapshot(t);
      expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    });
  }

  it('RLS: as Cara the database returns 0 rows of the request, invitation, quote, revisions and gaps [T3 (a) database level; data model RLS]', async () => {
    for (const tb of ['rfqs', 'invitations', 'quotes', 'quote_revisions', 'gaps', 'supplier_cases', 'cases']) expect(await t.sqlAs('cara', `select * from ${tb}`), tb).toEqual([]);
    expect(await t.sqlAs('cara', 'select * from outbox_events where case_id = $1', [CASE_1])).toEqual([]);
  });

  it('C\'s revisions stay in Ana\'s history, labelled "Invitation revoked" [T3 (a) "C\'s revisions stay in history"; contract 6.3, 6.6 label]', async () => {
    const quotes = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes;
    const c = quotes.find((q: any) => q.supplierOrgId === ORG.C);
    expect(c).toBeDefined();
    expect(c.label).toBe('Invitation revoked');
    expect(c.invitationStatus).toBe('revoked');
    expect(c.revisions.map((r: any) => [r.id, r.unitPrice, r.goodsTotal])).toEqual([[cIds.revisions[0], '49.70', '49650.30']]);
    expect((await t.sqlAdmin('select count(*)::int as n from quote_revisions where id = any($1)', [cIds.revisions]))[0].n).toBe(1);
    expect((await ana.get(`/api/revisions/${cIds.revisions[0]}`)).status).toBe(200);
  });

  it('Ana\'s page shows "Invitation revoked" on C\'s block, with the revision still listed [instruction Working means 4]', async () => {
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    const at = page.indexOf('data-testid="quote-block-C"');
    expect(at).toBeGreaterThan(-1);
    const next = page.indexOf('data-testid="quote-block-', at + 10);
    const block = page.slice(at, next > at ? next : undefined);
    expect(block).toContain('Invitation revoked');
    expect(block).toContain('49.70');
  });

  it('Ana\'s invitation list shows C as revoked with the reason; B is untouched [contract 6.6 /rfq invitations]', async () => {
    const list = (await ana.get(`/api/cases/${CASE_1}/rfq`)).json().invitations;
    const c = list.find((i: any) => i.supplierOrgId === ORG.C);
    expect(c).toMatchObject({ id: invC, status: 'revoked', label: 'Invitation revoked', revokeReason: 'synthetic test: invitation withdrawn' });
    expect(list.find((i: any) => i.supplierOrgId === ORG.B)).toMatchObject({ id: invB, status: 'quoted' });
  });

  it('the revoked quote no longer counts: the case stays "Quotes under review" for B, and C\'s three gaps leave the count (gaps 0), also in the tower [contract 6.2 "its quote no longer counts (status, gaps)"]', async () => {
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Quotes under review', responsible: 'Ana (A)', gaps: 0 });
    expect((await t.sqlOperator('select open_gaps from case_metadata'))[0].open_gaps).toBe(0);
  });

  it('revoked is final: revoking again → 409, inviting C again → 409, still one invitation row for C [4.2 "Revoked is final"; contract 6.2 "also a revoked one"]', async () => {
    await expectOneDenied(t, () => buyerAct(t, ana, 'invitation.revoke', { invitationId: invC, reason: 'again' }), 409);
    await expectOneDenied(t, () => buyerAct(t, ana, 'invitation.add', { supplierOrgId: ORG.C }), 409);
    expect(await t.sqlAdmin('select status from invitations where supplier_org_id = $1', [ORG.C])).toEqual([{ status: 'revoked' }]);
    expect((await cara.get(`/api/cases/${CASE_1}`)).status).toBe(404);
  });

  it('Ben is not affected and learns nothing of it: his case, quote and next revision still work [T1; 4.1]', async () => {
    const r = await ben.get(`/api/cases/${CASE_1}`);
    expect(r.status).toBe(200);
    const page = (await ben.get(`/cases/${CASE_1}`)).body;
    expect(page).not.toContain('Invitation revoked');
    expect(page).not.toContain(ORG_NAME.C);
    expect((await ben.get(`/api/cases/${CASE_1}/events`)).body).not.toContain('invitation.revoked');
    expect((await supplierAct(ben, 'quote.revise', { ...B_R2, freight: '118.00' })).status).toBe(200);
  });
});

describe('T3 (a) variant: the only quote\'s invitation is revoked', () => {
  it('with C the only live quote, revoking C puts the case back to "Request issued" with gaps 0 [contract 6.2 status table "Request issued (request open, no live quote)"]', async () => {
    const t = await createTestApp();
    try {
      const { ana, invC } = await playStory(t, { benR2: false, benQuote: undefined });
      // Ben withdraws, so only Cara's quote is live
      const ben = await t.as('ben');
      expect((await supplierAct(ben, 'quote.withdraw', { reason: 'synthetic' })).status).toBe(200);
      expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Quotes under review', gaps: 3 });
      expect((await buyerAct(t, ana, 'invitation.revoke', { invitationId: invC, reason: 'synthetic' })).status).toBe(200);
      expect((await ana.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Request issued', responsible: 'Invited suppliers', nextAction: 'Submit your quote', gaps: 0 });
    } finally { await t.close(); }
  });
});

describe('T3 (b) Bea revokes Ben\'s membership while he is signed in with a case assignment', () => {
  let t: TestApp; let ana: Client; let benApi: Client; let benHtml: Client; let benCase: Client; let bea: Client;
  let bQuote = ''; let benInvVersion = 0;

  beforeAll(async () => {
    t = await createTestApp();
    const s = await playStory(t);
    ana = s.ana; benApi = s.ben;
    benHtml = await t.as('ben'); // a browser session used for the trade desk
    benCase = await t.as('ben'); // a browser session used for the case page
    bea = await t.as('bea');
    bQuote = s.b1.quoteId;
    benInvVersion = (await benApi.get(`/api/cases/${CASE_1}`)).json().case.version;
    expect((await benHtml.get(`/cases/${CASE_1}`)).status).toBe(200);
  });
  afterAll(async () => { await t.close(); });

  it('before: Ben holds one active supplier assignment on the case [instruction Start from "Suppliers get their case assignment"]', async () => {
    const asg = await t.sqlAdmin('select role, status, permissions from case_assignments where case_id = $1 and user_id = $2', [CASE_1, t.personas.ben.userId]);
    expect(asg.length).toBe(1);
    expect([asg[0].role, asg[0].status]).toEqual(['supplier', 'active']);
    expect([...asg[0].permissions].sort()).toEqual(['case.view', 'quote.submit']);
  });

  it('Bea revokes Ben: one audit and one membership.revoked outbox event; his membership and his case assignment are revoked in the same step [T3 (b); T22; closes the m1 open check; contract 2.1 membership.revoke]', async () => {
    await expectOneOk(t, () => act(bea, 'membership.revoke', { expectedVersion: 1, payload: { membershipId: t.personas.ben.membershipId, reason: 'synthetic test: left the organization' } }), 'membership.revoke', 'membership.revoked', 'bea');
    expect((await t.sqlAdmin('select status from memberships where id = $1', [t.personas.ben.membershipId]))[0].status).toBe('revoked');
    expect(await t.sqlAdmin('select status from case_assignments where case_id = $1 and user_id = $2', [CASE_1, t.personas.ben.userId])).toEqual([{ status: 'revoked' }]);
  });

  for (const path of [`/api/cases/${CASE_1}`, `/api/cases/${CASE_1}/rfq`, `/api/cases/${CASE_1}/quotes`, `/api/cases/${CASE_1}/audit`, '/api/cases', '/api/me']) {
    it(`Ben's next request GET ${path} → 404 with no data [T3 (b); contract 4 "any /api/* request → 404"]`, async () => {
      expectError(await benApi.get(path), 404, 'not_found');
    });
  }

  it('Ben\'s own quote id → 404 [T3 (b)]', async () => {
    expectError(await benApi.get(`/api/quotes/${bQuote}`), 404, 'not_found');
  });

  it('Ben\'s quote.revise → 404, no outbox event, no new revision [T3 (b); 4.1 "Revoked person: refused"]', async () => {
    const before = await m2Snapshot(t);
    const r = await act(benApi, 'quote.revise', { caseId: CASE_1, expectedVersion: benInvVersion, payload: B_R2 });
    expectError(r, 404, 'not_found');
    const after = await m2Snapshot(t);
    expect(after.quote_revisions).toBe(before.quote_revisions);
    expect(after.outbox_events).toBe(before.outbox_events);
    expect(after.invitationVersions).toEqual(before.invitationVersions);
  });

  it('Ben\'s case page → 404 with no data [T3 (b); contract 4 "any /cases/* … request → 404"]', async () => {
    const r = await benCase.get(`/cases/${CASE_1}`);
    expect(r.status).toBe(404);
    for (const s of ['Gold bars', '49.80', '49,750.20', 'Region North']) expect(r.body).not.toContain(s);
  });

  it('Ben\'s next page request (the trade desk) → 303 to /sign-in?ended=1, as in m1 T22; he cannot sign in again [T3 (b); T22; contract 4]', async () => {
    const r = await benHtml.get('/desk');
    expect(r.status).toBe(303);
    expect(r.headers.location).toBe('/sign-in?ended=1');
    const again = await t.anonymous().postForm('/sign-in', { persona: 'ben' });
    expect(again.status).toBe(303);
    expect(again.headers.location).toBe('/sign-in?ended=1');
  });

  it('RLS: as Ben the database returns 0 rows of the case and of B\'s quote [T3 (b) database level; data model RLS "active membership"]', async () => {
    for (const tb of ['rfqs', 'invitations', 'quotes', 'quote_revisions', 'gaps', 'supplier_cases', 'cases']) expect(await t.sqlAs('ben', `select * from ${tb}`), tb).toEqual([]);
  });

  it('B\'s revisions stay in Ana\'s history; Bo and Bea (B, no assignment) still see nothing [T3; 4.1]', async () => {
    const b = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes.find((q: any) => q.supplierOrgId === ORG.B);
    expect(b.revisions.map((r: any) => r.revisionNo).sort()).toEqual([1, 2]);
    for (const p of ['bo', 'bea'] as const) {
      const c = await t.as(p);
      expectError(await c.get(`/api/cases/${CASE_1}`), 404, 'not_found');
      expectError(await c.get(`/api/quotes/${bQuote}`), 404, 'not_found');
    }
  });
});

describe('T3 (b) variant: a member revoked before the request is published gets no assignment', () => {
  it('Bea revokes Ben, then Ana publishes to B and C: no assignment for Ben, only Cara\'s [contract 6.2 rfq.publish "per active member of that org holding quote.submit"]', async () => {
    const t = await createTestApp();
    try {
      const bea = await t.as('bea');
      expect((await act(bea, 'membership.revoke', { expectedVersion: 1, payload: { membershipId: t.personas.ben.membershipId, reason: 'synthetic' } })).status).toBe(200);
      const { publishLot } = await import('./m2-helpers.js');
      await publishLot(t);
      const asg = await t.sqlAdmin(`select user_id, role from case_assignments where case_id = $1 and status = 'active' order by role, user_id`, [CASE_1]);
      expect(asg).toEqual([{ user_id: t.personas.ana.userId, role: 'buyer' }, { user_id: t.personas.cara.userId, role: 'supplier' }]);
    } finally { await t.close(); }
  });
});
