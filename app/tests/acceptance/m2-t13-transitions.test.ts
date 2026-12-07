// T13, the m2 rows: every m2 action of contract 6.2 has a generated "allowed" test for its role and a "denied" test
// for every other persona; the page buttons match can{} (design review part 5 T13; 3.1 "one transition table drives
// four things"; 4.1 permissions; instruction "Working means" 2, Output T13; contract 2.2 error answers, 6.2 transition
// table, 6.3 check order, 6.6 routes, 6.7 form routes). SYNTHETIC DEMO: synthetic personas, lot and prices only.
//
// How "denied" is read from the contract:
// - buyer actions on a Draft case: nobody else is assigned → 404 for everyone (2.2 "case not visible").
// - buyer actions on a published case: Ben and Cara are assigned suppliers, see the case and lack `rfq.manage` → 403
//   (2.2 "can see the target but lacks the permission"); everyone else → 404 (6.2 "case-targeted m2 actions → 404").
// - supplier actions target "the supplier's own invitation": a person with no live invitation → 404 (6.3 check order),
//   which includes Ana. Cara is not a "denied" persona for quote.submit (she is the allowed role on her own
//   invitation); for quote.revise / quote.withdraw she is tested as "cannot touch B's quote" (409 on her own, B unchanged).
// - org.suspend / org.reinstate have no case: without the platform grant `org.status` → 403, as for clock.advance (2.2).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client, type Res } from '../../src/testing.js';
import { ALL_PERSONAS, type Persona, expectError } from './helpers.js';
import { CASE_1, ORG, LOT, B_R1, B_R2, C_R1, act, ok, openCase, publishLot, supplierAct, caseVersion, m2Snapshot, auditCounts } from './m2-helpers.js';

interface Spec {
  action: string; section: string; allowed: Persona; outboxType: string;
  denied: Partial<Record<Persona, 403 | 404>>;
  setup: (t: TestApp) => Promise<void>;
  send: (t: TestApp, c: Client, p: Persona) => Promise<Res>;
  afterAllowed: (t: TestApp, r: Res) => Promise<void>;
}

const others = (skip: Persona[], status: (p: Persona) => 403 | 404) =>
  Object.fromEntries(ALL_PERSONAS.filter((p) => !skip.includes(p)).map((p) => [p, status(p)])) as Partial<Record<Persona, 403 | 404>>;
const SUPPLIERS: Persona[] = ['ben', 'cara'];

/** The version a persona would send: its own invitation's if it has one, else the case version (it is refused before the version check). */
async function versionFor(t: TestApp, p: Persona): Promise<number> {
  const [inv] = await t.sqlAdmin('select version from invitations where supplier_org_id = $1', [t.personas[p].orgId]);
  return inv ? inv.version : caseVersion(t);
}
const invitationOf = async (t: TestApp, org: string) => (await t.sqlAdmin('select id, status, version from invitations where supplier_org_id = $1', [org]))[0];
const published = async (t: TestApp) => { await publishLot(t); };
const benQuoted = async (t: TestApp) => { await publishLot(t); await ok(supplierAct(await t.as('ben'), 'quote.submit', B_R1)); };

const TABLE: Spec[] = [
  {
    action: 'rfq.save', section: 'contract 6.2 rfq.save (buyer, case Draft); 2.2 hidden case = 404', allowed: 'ana', outboxType: 'rfq.draft_saved',
    denied: others(['ana'], () => 404),
    setup: async (t) => { await openCase(t); },
    send: async (t, c) => act(c, 'rfq.save', { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { ...LOT, invitees: [ORG.B, ORG.C] } }),
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'rfq.save', caseId: CASE_1, caseVersion: 2 });
      expect(r.json().result).toMatchObject({ caseId: CASE_1, status: 'Draft', number: 'RFQ-0001', rfqStatus: 'draft', fineG: '999.000' });
      expect((await t.sqlAdmin('select status from rfqs'))).toEqual([{ status: 'draft' }]);
      expect((await t.sqlAdmin('select status, version from cases'))[0]).toEqual({ status: 'Draft', version: 2 });
      expect((await t.sqlAdmin('select count(*)::int as n from rfq_draft_invitees'))[0].n).toBe(2);
      expect((await t.sqlAdmin('select count(*)::int as n from invitations'))[0].n).toBe(0);
    },
  },
  {
    action: 'rfq.publish', section: 'contract 6.2 rfq.publish (buyer, case Draft); 2.2 hidden case = 404', allowed: 'ana', outboxType: 'rfq.published',
    denied: others(['ana'], () => 404),
    setup: async (t) => { await openCase(t); },
    send: async (t, c) => act(c, 'rfq.publish', { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { ...LOT, invitees: [ORG.B, ORG.C] } }),
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'rfq.publish', caseId: CASE_1, caseVersion: 2 });
      expect(r.json().result).toMatchObject({ status: 'Request issued', rfqStatus: 'open' });
      expect((await t.sqlAdmin('select status from rfqs'))).toEqual([{ status: 'open' }]);
      expect((await t.sqlAdmin('select status, version, open_gaps from cases'))[0]).toEqual({ status: 'Request issued', version: 2, open_gaps: 0 });
      expect((await t.sqlAdmin('select count(*)::int as n from invitations'))[0].n).toBe(2);
      expect((await t.sqlAdmin(`select count(*)::int as n from case_assignments where role = 'supplier' and status = 'active'`))[0].n).toBe(2);
    },
  },
  {
    action: 'invitation.add', section: 'contract 6.2 invitation.add (buyer, Request issued); suppliers see the case but lack rfq.manage = 403; others 404', allowed: 'ana', outboxType: 'invitation.created',
    denied: others(['ana'], (p) => (SUPPLIERS.includes(p) ? 403 : 404)),
    setup: published,
    send: async (t, c) => act(c, 'invitation.add', { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { supplierOrgId: ORG.D } }),
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'invitation.add', caseId: CASE_1, caseVersion: 3 });
      expect((await invitationOf(t, ORG.D)).id).toBe(r.json().result.invitationId);
      expect((await invitationOf(t, ORG.D)).status).toBe('active');
      expect((await t.sqlAdmin(`select count(*)::int as n from case_assignments where org_id = $1 and status = 'active'`, [ORG.D]))[0].n).toBe(1);
    },
  },
  {
    action: 'invitation.revoke', section: 'contract 6.2 invitation.revoke (buyer); 4.1 "Revoke invitation: own RFQ"; suppliers 403, others 404', allowed: 'ana', outboxType: 'invitation.revoked',
    denied: others(['ana'], (p) => (SUPPLIERS.includes(p) ? 403 : 404)),
    setup: published,
    // Ben tries to revoke C's invitation, everyone else B's... the buyer revokes C's
    send: async (t, c, p) => act(c, 'invitation.revoke', { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { invitationId: (await invitationOf(t, p === 'cara' ? ORG.B : ORG.C)).id, reason: 'synthetic test revoke' } }),
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'invitation.revoke', caseId: CASE_1, caseVersion: 3 });
      expect(r.json().result.invitationStatus).toBe('revoked');
      expect((await invitationOf(t, ORG.C)).status).toBe('revoked');
      expect((await invitationOf(t, ORG.B)).status).toBe('active');
      expect(await t.sqlAdmin('select status from case_assignments where org_id = $1', [ORG.C])).toEqual([{ status: 'revoked' }]);
    },
  },
  {
    action: 'rfq.cancel', section: 'contract 6.2 rfq.cancel (buyer, published request → case Cancelled); suppliers 403, others 404', allowed: 'ana', outboxType: 'rfq.cancelled',
    denied: others(['ana'], (p) => (SUPPLIERS.includes(p) ? 403 : 404)),
    setup: published,
    send: async (t, c) => act(c, 'rfq.cancel', { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { reason: 'synthetic test cancel' } }),
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'rfq.cancel', caseId: CASE_1, caseVersion: 3 });
      expect((await t.sqlAdmin('select status from rfqs'))).toEqual([{ status: 'cancelled' }]);
      expect((await t.sqlAdmin('select status from invitations'))).toEqual([{ status: 'closed' }, { status: 'closed' }]);
      expect((await t.sqlAdmin('select status, version from cases'))[0]).toEqual({ status: 'Cancelled', version: 3 });
      const ben = await t.as('ben');
      const v = (await ben.get(`/api/cases/${CASE_1}`)).json();
      expect(v.case).toMatchObject({ status: 'Request cancelled', nextAction: 'none' });
      expect(v.can).toEqual({ submit: false, revise: false, withdraw: false });
      const s = await supplierAct(ben, 'quote.submit', B_R1);
      expect(s.status).toBe(409);
      expect(s.json().error.message).toBe('The request is not open');
    },
  },
  {
    action: 'quote.submit', section: 'contract 6.2 quote.submit (invited supplier with quote.submit); 6.3 check order "404 (not assigned / no live invitation)"', allowed: 'ben', outboxType: 'quote.submitted',
    denied: others(['ben', 'cara'], () => 404),
    setup: published,
    send: async (t, c, p) => act(c, 'quote.submit', { caseId: CASE_1, expectedVersion: await versionFor(t, p), payload: B_R1 }),
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'quote.submit', caseId: CASE_1, caseVersion: 3, targetVersion: 2 });
      expect(r.json().result).toMatchObject({ revisionNo: 1, goodsTotal: '50049.90', currency: 'SYN', gaps: [], quoteStatus: 'under_review' });
      expect(await t.sqlAdmin('select supplier_org_id, status, current_revision_no from quotes')).toEqual([{ supplier_org_id: ORG.B, status: 'under_review', current_revision_no: 1 }]);
      expect((await invitationOf(t, ORG.B))).toMatchObject({ status: 'quoted', version: 2 });
      expect((await t.sqlAdmin('select status from cases'))[0].status).toBe('Quotes under review');
    },
  },
  {
    action: 'quote.revise', section: 'contract 6.2 quote.revise (the supplier\'s own quote); 6.3 check order', allowed: 'ben', outboxType: 'quote.revised',
    denied: others(['ben', 'cara'], () => 404),
    setup: benQuoted,
    send: async (t, c, p) => act(c, 'quote.revise', { caseId: CASE_1, expectedVersion: await versionFor(t, p), payload: B_R2 }),
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'quote.revise', caseId: CASE_1, caseVersion: 4, targetVersion: 3 });
      expect(r.json().result).toMatchObject({ revisionNo: 2, goodsTotal: '49750.20', quoteStatus: 'under_review' });
      expect((await t.sqlAdmin('select count(*)::int as n from quote_revisions'))[0].n).toBe(2);
      expect((await t.sqlAdmin('select current_revision_no from quotes'))[0].current_revision_no).toBe(2);
    },
  },
  {
    action: 'quote.withdraw', section: 'contract 6.2 quote.withdraw (the supplier\'s own quote); 6.3 check order', allowed: 'ben', outboxType: 'quote.withdrawn',
    denied: others(['ben', 'cara'], () => 404),
    setup: benQuoted,
    send: async (t, c, p) => act(c, 'quote.withdraw', { caseId: CASE_1, expectedVersion: await versionFor(t, p), payload: { reason: 'synthetic test withdraw' } }),
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'quote.withdraw', caseId: CASE_1, caseVersion: 4, targetVersion: 3 });
      expect(r.json().result.quoteStatus).toBe('withdrawn');
      expect((await t.sqlAdmin('select status from quotes'))[0].status).toBe('withdrawn');
      expect((await t.sqlAdmin('select status from cases'))[0].status).toBe('Request issued');
    },
  },
  {
    action: 'org.suspend', section: 'contract 6.2 org.suspend (platform grant org.status); 2.2 lacking the permission = 403', allowed: 'priya', outboxType: 'org.suspended',
    denied: others(['priya'], () => 403),
    setup: async () => {},
    send: async (_t, c) => act(c, 'org.suspend', { payload: { orgId: ORG.B, reason: 'synthetic test suspend' } }),
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'org.suspend', caseId: null, caseVersion: null });
      expect(r.json().result).toEqual({ orgId: ORG.B, status: 'suspended' });
      expect((await t.sqlAdmin('select status from organizations where id = $1', [ORG.B]))[0].status).toBe('suspended');
    },
  },
  {
    action: 'org.reinstate', section: 'contract 6.2 org.reinstate (platform grant org.status); 2.2 lacking the permission = 403', allowed: 'priya', outboxType: 'org.reinstated',
    denied: others(['priya'], () => 403),
    setup: async (t) => { await ok(act(await t.as('priya'), 'org.suspend', { payload: { orgId: ORG.B, reason: 'synthetic test suspend' } })); },
    send: async (_t, c) => act(c, 'org.reinstate', { payload: { orgId: ORG.B, reason: 'synthetic test reinstate' } }),
    afterAllowed: async (t, r) => {
      expect(r.json().result).toEqual({ orgId: ORG.B, status: 'approved' });
      expect((await t.sqlAdmin('select status from organizations where id = $1', [ORG.B]))[0].status).toBe('approved');
    },
  },
];

describe('T13 m2 transition table (generated allow/deny tests)', () => {
  for (const spec of TABLE) {
    describe(spec.action, () => {
      it(`ALLOWED: ${spec.allowed} may ${spec.action} → 200, one ok audit event, one ${spec.outboxType} outbox event [${spec.section}]`, async () => {
        const t = await createTestApp();
        try {
          await spec.setup(t);
          const c = await t.as(spec.allowed);
          const before = await auditCounts(t);
          const r = await spec.send(t, c, spec.allowed);
          expect(r.status, r.body).toBe(200);
          const after = await auditCounts(t);
          expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 1, denied: 0, outbox: 1 });
          const [a] = await t.sqlAdmin('select * from audit_events order by id desc limit 1');
          expect([a.action, a.result, a.actor_user_id]).toEqual([spec.action, 'ok', t.personas[spec.allowed].userId]);
          const [o] = await t.sqlAdmin('select * from outbox_events order by seq desc limit 1');
          expect(o.type).toBe(spec.outboxType);
          await spec.afterAllowed(t, r);
        } finally { await t.close(); }
      });

      describe('DENIED', () => {
        let t: TestApp;
        beforeAll(async () => { t = await createTestApp(); await spec.setup(t); });
        afterAll(async () => { await t.close(); });

        for (const [p, status] of Object.entries(spec.denied) as Array<[Persona, 403 | 404]>) {
          it(`DENIED: ${p} may not ${spec.action} → ${status}, one denied audit event, no outbox, nothing changed [${spec.section}]`, async () => {
            const c = await t.as(p);
            const stateBefore = await m2Snapshot(t);
            const before = await auditCounts(t);
            const r = await spec.send(t, c, p);
            expectError(r, status, status === 404 ? 'not_found' : 'forbidden');
            const after = await auditCounts(t);
            expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 0, denied: 1, outbox: 0 });
            const [a] = await t.sqlAdmin('select * from audit_events order by id desc limit 1');
            expect([a.action, a.result, a.status_code, a.actor_user_id]).toEqual([spec.action, 'denied', status, t.personas[p].userId]);
            const stateAfter = await m2Snapshot(t);
            expect({ ...stateAfter, audit_events: 0 }).toEqual({ ...stateBefore, audit_events: 0 });
          });
        }

        it(`DENIED: signed out may not ${spec.action} → 404, no outbox, nothing changed [contract 2.2 "not signed in"]`, async () => {
          const stateBefore = await m2Snapshot(t);
          const r = await spec.send(t, t.anonymous(), 'dev');
          expectError(r, 404, 'not_found');
          const stateAfter = await m2Snapshot(t);
          expect({ ...stateAfter, audit_events: 0 }).toEqual({ ...stateBefore, audit_events: 0 });
        });
      });
    });
  }
});

describe('T13 m2: the other invited supplier cannot touch B\'s quote (Cara, with no quote of her own)', () => {
  let t: TestApp; let cara: Client;
  beforeAll(async () => { t = await createTestApp(); await benQuoted(t); cara = await t.as('cara'); });
  afterAll(async () => { await t.close(); });

  for (const [action, payload] of [['quote.revise', B_R2], ['quote.withdraw', { reason: 'synthetic' }]] as Array<[string, any]>) {
    it(`DENIED: cara's ${action} never reaches B's quote → 409 on her own invitation, one denied audit event, B's quote unchanged [contract 6.2 "the supplier's own invitation"; 4.1 "own org's quote"]`, async () => {
      const stateBefore = await m2Snapshot(t);
      const before = await auditCounts(t);
      const r = await supplierAct(cara, action, payload);
      expectError(r, 409, 'invalid_state');
      const after = await auditCounts(t);
      expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 0, denied: 1, outbox: 0 });
      const stateAfter = await m2Snapshot(t);
      expect({ ...stateAfter, audit_events: 0 }).toEqual({ ...stateBefore, audit_events: 0 });
    });
  }

  it('DENIED: cara sending B\'s invitation version does not act on B\'s invitation: a version that is stale for her → 409 stale_version [contract 6.2 "the invitation\'s version"; 6.3 check order]', async () => {
    const [b] = await t.sqlAdmin('select version from invitations where supplier_org_id = $1', [ORG.B]);
    const [c] = await t.sqlAdmin('select version from invitations where supplier_org_id = $1', [ORG.C]);
    expect(b.version).not.toBe(c.version);
    const r = await act(cara, 'quote.submit', { caseId: CASE_1, expectedVersion: b.version, payload: C_R1 });
    expectError(r, 409, 'stale_version');
    expect((await t.sqlAdmin('select count(*)::int as n from quotes'))[0].n).toBe(1);
  });

  it('ALLOWED: cara may quote.submit on her own invitation → 200; B\'s quote and invitation version are untouched [contract 6.2]', async () => {
    const [b] = await t.sqlAdmin('select version from invitations where supplier_org_id = $1', [ORG.B]);
    const r = await supplierAct(cara, 'quote.submit', C_R1);
    expect(r.status, r.body).toBe(200);
    expect((await t.sqlAdmin('select version from invitations where supplier_org_id = $1', [ORG.B]))[0].version).toBe(b.version);
    expect((await t.sqlAdmin('select current_revision_no from quotes where supplier_org_id = $1', [ORG.B]))[0].current_revision_no).toBe(1);
  });
});

describe('T13 m2: can{} and the page buttons follow the same table', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client;
  beforeAll(async () => { t = await createTestApp(); ana = await openCase(t); });
  afterAll(async () => { await t.close(); });

  const has = (body: string, action: string) => body.includes(`action="${action}"`);
  const buyerForms = (body: string) => ({
    cancel: has(body, `/cases/${CASE_1}/cancel`), rfq: has(body, `/cases/${CASE_1}/rfq`), invite: has(body, `/cases/${CASE_1}/invitations`),
    revoke: /action="\/cases\/PMGT-2027-001\/invitations\/[0-9a-f-]+\/revoke"/.test(body), cancelRfq: has(body, `/cases/${CASE_1}/rfq/cancel`),
  });
  const supplierForms = (body: string) => ({
    submit: has(body, `/cases/${CASE_1}/quote`) && body.includes('name="do" value="submit"'),
    revise: has(body, `/cases/${CASE_1}/quote`) && body.includes('name="do" value="revise"'),
    withdraw: has(body, `/cases/${CASE_1}/quote/withdraw`),
  });

  for (const p of ALL_PERSONAS) {
    it(`/api/me can{} for ${p}: loadSample and orgStatus only with Priya's grants [contract 6 "/api/me can{} has two more flags"; 6.2 org.*, demo.sample]`, async () => {
      const can = (await (await t.as(p)).get('/api/me')).json().can;
      expect(can).toMatchObject({ loadSample: p === 'priya', orgStatus: p === 'priya', openCase: p === 'ana' });
    });
  }

  it('Draft: Ana can save, publish and cancel the case; the page shows exactly those forms [contract 6 "can{} for the buyer"; 6.7]', async () => {
    const r = (await ana.get(`/api/cases/${CASE_1}`)).json();
    expect(r.can).toMatchObject({ cancel: true, saveRfq: true, publishRfq: true, invite: false, revokeInvitation: false, cancelRfq: false });
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    expect(buyerForms(page)).toEqual({ cancel: true, rfq: true, invite: false, revoke: false, cancelRfq: false });
    expect(page).toContain('value="save"');
    expect(page).toContain('value="publish"');
    expect(supplierForms(page)).toEqual({ submit: false, revise: false, withdraw: false });
  });

  it('Request issued: Ana can invite, revoke and cancel the request, no longer save, publish or cancel the Draft; the page matches [contract 6.2 "From" column; instruction Design "After publishing: read-only"]', async () => {
    await ok(act(ana, 'rfq.publish', { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, invitees: [ORG.B, ORG.C] } }));
    const r = (await ana.get(`/api/cases/${CASE_1}`)).json();
    expect(r.can).toMatchObject({ cancel: false, saveRfq: false, publishRfq: false, invite: true, revokeInvitation: true, cancelRfq: true });
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    expect(buyerForms(page)).toEqual({ cancel: false, rfq: false, invite: true, revoke: true, cancelRfq: true });
    expect(supplierForms(page)).toEqual({ submit: false, revise: false, withdraw: false });
  });

  it('Invited to quote: Ben and Cara can submit only; their pages show the submit form and no buyer form [contract 6.2 "Supplier can{}"; instruction Design "Supplier quote"]', async () => {
    ben = await t.as('ben'); cara = await t.as('cara');
    for (const [c, name] of [[ben, 'Quillstone Refining (B)'], [cara, 'Velmora Metals (C)']] as Array<[Client, string]>) {
      expect((await c.get(`/api/cases/${CASE_1}`)).json().can).toEqual({ submit: true, revise: false, withdraw: false });
      const page = (await c.get(`/cases/${CASE_1}`)).body;
      expect(supplierForms(page)).toEqual({ submit: true, revise: false, withdraw: false });
      expect(buyerForms(page)).toEqual({ cancel: false, rfq: false, invite: false, revoke: false, cancelRfq: false });
      expect(page.replace(/<[^>]+>/g, '')).toContain(`Submit revision 1 as ${name}`);
    }
  });

  it('Quote under review: Ben can revise and withdraw, not submit; the page shows "Submit revision 2 as …" and "Withdraw quote as …" [contract 6.2; instruction Design]', async () => {
    await ok(supplierAct(ben, 'quote.submit', B_R1));
    expect((await ben.get(`/api/cases/${CASE_1}`)).json().can).toEqual({ submit: false, revise: true, withdraw: true });
    const page = (await ben.get(`/cases/${CASE_1}`)).body;
    expect(supplierForms(page)).toEqual({ submit: false, revise: true, withdraw: true });
    const text = page.replace(/<[^>]+>/g, '');
    expect(text).toContain('Submit revision 2 as Quillstone Refining (B)');
    expect(text).toContain('Withdraw quote as Quillstone Refining (B)');
    // Cara is unchanged by Ben's quote
    expect((await cara.get(`/api/cases/${CASE_1}`)).json().can).toEqual({ submit: true, revise: false, withdraw: false });
  });

  it('Quote withdrawn: Ben can do nothing more; no quote form on his page [contract 6.2 quote.withdraw "final"]', async () => {
    await ok(supplierAct(ben, 'quote.withdraw', {}));
    expect((await ben.get(`/api/cases/${CASE_1}`)).json().can).toEqual({ submit: false, revise: false, withdraw: false });
    expect(supplierForms((await ben.get(`/cases/${CASE_1}`)).body)).toEqual({ submit: false, revise: false, withdraw: false });
  });

  it('Cancelled: nobody can do anything; no form on Ana\'s or Cara\'s page [contract 6.2 rfq.cancel "final"]', async () => {
    await ok(act(ana, 'rfq.cancel', { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { reason: 'synthetic' } }));
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().can).toMatchObject({ cancel: false, saveRfq: false, publishRfq: false, invite: false, revokeInvitation: false, cancelRfq: false });
    expect(buyerForms((await ana.get(`/cases/${CASE_1}`)).body)).toEqual({ cancel: false, rfq: false, invite: false, revoke: false, cancelRfq: false });
    expect((await cara.get(`/api/cases/${CASE_1}`)).json().can).toEqual({ submit: false, revise: false, withdraw: false });
    expect(supplierForms((await cara.get(`/cases/${CASE_1}`)).body)).toEqual({ submit: false, revise: false, withdraw: false });
  });

  it('the control tower shows the organization status forms and the sample button to Priya only [contract 6.7 /tower/orgs/:orgId/status, /tower/sample]', async () => {
    const page = (await (await t.as('priya')).get('/tower')).body;
    expect(page).toContain(`/tower/orgs/${ORG.B}/status`);
    expect(page).not.toContain(`/tower/orgs/${ORG.P}/status`); // trading organizations only
    for (const p of ALL_PERSONAS.filter((x) => x !== 'priya')) {
      const r = await (await t.as(p)).get('/tower');
      expect(r.status).toBe(404);
      expect(r.body).not.toContain('/tower/orgs/');
      expect(r.body).not.toContain('/tower/sample');
    }
  });
});

describe('T13 m2: the HTML form routes are refused for the wrong persona, with nothing written', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); await benQuoted(t); });
  afterAll(async () => { await t.close(); });

  const FORMS: Array<[string, (t: TestApp) => Promise<string>, Record<string, string>, Persona[]]> = [
    ['POST /cases/:id/invitations', async () => `/cases/${CASE_1}/invitations`, { supplierOrgId: ORG.D }, ['ben', 'cara', 'bo', 'dev', 'priya']],
    ['POST /cases/:id/invitations/:id/revoke', async (t) => `/cases/${CASE_1}/invitations/${(await invitationOf(t, ORG.B)).id}/revoke`, { reason: 'synthetic' }, ['ben', 'cara', 'bo', 'dev', 'priya']],
    ['POST /cases/:id/rfq/cancel', async () => `/cases/${CASE_1}/rfq/cancel`, { reason: 'synthetic' }, ['ben', 'cara', 'bo', 'dev', 'priya']],
    ['POST /cases/:id/quote/withdraw', async () => `/cases/${CASE_1}/quote/withdraw`, { reason: 'synthetic' }, ['ana', 'bo', 'bea', 'dev', 'priya']],
    ['POST /tower/orgs/:orgId/status', async () => `/tower/orgs/${ORG.B}/status`, { do: 'suspend', reason: 'synthetic' }, ['ana', 'ben', 'bo', 'dev', 'rui']],
    ['POST /tower/sample', async () => '/tower/sample', {}, ['ana', 'ben', 'bo', 'dev', 'rui']],
  ];
  for (const [name, url, fields, personas] of FORMS) {
    for (const p of personas) {
      it(`${name} as ${p}: no change (not a 200 page with data, no outbox event, no row touched) [contract 6.7 "a refusal shows the reason, nothing saved"; 2.2]`, async () => {
        const c = await t.as(p);
        const stateBefore = await m2Snapshot(t);
        const expectedVersion = String(await versionFor(t, p));
        const r = await c.postForm(await url(t), { ...fields, expectedVersion });
        expect(r.status).not.toBe(500);
        expect(r.status).not.toBe(200);
        const stateAfter = await m2Snapshot(t);
        expect({ ...stateAfter, audit_events: 0 }).toEqual({ ...stateBefore, audit_events: 0 });
        expect((await t.sqlAdmin('select count(*)::int as n from cases'))[0].n).toBe(1);
      });
    }
  }
});
