// T1 quote privacy, the m2 surfaces (design review part 5.1 T1; 4.1 permissions "See quote revisions: own org's only",
// "See invitation list: own invitation only", "Audit view: own org's actions"; 4.3 "Tenant isolation (second layer)",
// "Operator metadata only"; BLUEPRINT ch. 3 deny by default, ch. 5 "404 for hidden records"; instruction "Working means" 3;
// contract 6.2 supplier view, 6.6 routes; data model RLS). Not built in m2, so not tested: search, notification previews,
// JARVIS, the room. SYNTHETIC DEMO: synthetic personas, lot and prices only.
// Deviation from the sample story, on purpose: Ben's r1 leaves insurance blank, so that B also owns a gap id
// (closed by r2) that Cara can be refused on. Prices and totals are those of the design review 3.2.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { expectError, type Persona } from './helpers.js';
import { CASE_1, ORG, ORG_NAME, B_R1, playStory } from './m2-helpers.js';

interface Ids { quote: string; revisions: string[]; gaps: string[]; invitation: string }

let t: TestApp;
let ana: Client;
const ids: Record<'B' | 'C', Ids> = { B: { quote: '', revisions: [], gaps: [], invitation: '' }, C: { quote: '', revisions: [], gaps: [], invitation: '' } };

// What must never reach the other supplier: names, ids and figures (design review 3.2).
const SECRETS = {
  B: { org: ORG.B, name: ORG_NAME.B, person: /\bBen\b/, figures: ['50.10', '49.80', '50049.90', '49750.20', '50,049.90', '49,750.20', '150.00', '120.00'] },
  C: { org: ORG.C, name: ORG_NAME.C, person: /\bCara\b/, figures: ['49.70', '49650.30', '49,650.30'] },
} as const;

function expectNothingOf(raw: string, other: 'B' | 'C', where: string) {
  const s = SECRETS[other];
  // The quote form's static input hints (placeholder="50.10") are the same for every supplier and are not data.
  const body = raw.replace(/ placeholder="[^"]*"/g, '');
  expect(body, `${where}: organization name of ${other}`).not.toContain(s.name);
  expect(body, `${where}: organization id of ${other}`).not.toContain(s.org);
  expect(s.person.test(body), `${where}: person of ${other}`).toBe(false);
  for (const f of s.figures) expect(body, `${where}: figure ${f} of ${other}`).not.toContain(f);
  for (const id of [ids[other].quote, ids[other].invitation, ...ids[other].revisions, ...ids[other].gaps]) expect(body, `${where}: id ${id} of ${other}`).not.toContain(id);
  // T26: D (approved, not invited) is never visible to B or C
  expect(body, `${where}: Tessaro (D)`).not.toContain(ORG_NAME.D);
  expect(body, `${where}: org id of D`).not.toContain(ORG.D);
}

beforeAll(async () => {
  t = await createTestApp();
  const s = await playStory(t, { benQuote: { ...B_R1, insurance: undefined } });
  ana = s.ana;
  const quotes = (await ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes;
  for (const L of ['B', 'C'] as const) {
    const q = quotes.find((x: any) => x.supplierOrgId === ORG[L]);
    ids[L] = { quote: q.id, revisions: q.revisions.map((r: any) => r.id), gaps: q.revisions.flatMap((r: any) => r.gaps.map((g: any) => g.id)), invitation: L === 'B' ? s.invB : s.invC };
  }
});
afterAll(async () => { await t.close(); });

describe('T1 sanity: the buyer sees both quotes, so the refusals below are not vacuous', () => {
  it('Ana reads two quotes: B with r1 and r2 (one closed gap), C with r1 and three open gaps [contract 6.6; 4.1 "all on own RFQ"]', async () => {
    expect(ids.B.revisions.length).toBe(2);
    expect(ids.B.gaps.length).toBe(1);
    expect(ids.C.revisions.length).toBe(1);
    expect(ids.C.gaps.length).toBe(3);
    for (const L of ['B', 'C'] as const) {
      expect((await ana.get(`/api/quotes/${ids[L].quote}`)).status).toBe(200);
      for (const r of ids[L].revisions) expect((await ana.get(`/api/revisions/${r}`)).status).toBe(200);
      for (const g of ids[L].gaps) expect((await ana.get(`/api/gaps/${g}`)).status).toBe(200);
    }
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    expect(page).toContain('data-testid="quote-block-B"');
    expect(page).toContain('data-testid="quote-block-C"');
  });
});

for (const [me, mine, other] of [['ben', 'B', 'C'], ['cara', 'C', 'B']] as Array<[Persona, 'B' | 'C', 'B' | 'C']>) {
  describe(`T1 ${me} (${mine}) sees only the own quote, nothing of ${other}`, () => {
    let c: Client;
    beforeAll(async () => { c = await t.as(me); });

    it(`${me}: trade desk lists the case as an own quote, with nothing of ${other} [T1 trade desk; contract 4 /desk, 6.2 supplier view]`, async () => {
      const r = await c.get('/desk');
      expect(r.status).toBe(200);
      expect(r.body).toContain(CASE_1);
      expect(r.body).toContain('Quote under review');
      expectNothingOf(r.body, other, '/desk');
    });

    it(`${me}: GET /api/cases gives the supplier view (never the buyer's status, version or gap count) [T1; contract 6.2 "A supplier never sees that row"]`, async () => {
      const r = await c.get('/api/cases');
      expect(r.status).toBe(200);
      const cases = r.json().cases;
      expect(cases.length).toBe(1);
      expect(cases[0]).toMatchObject({ id: CASE_1, status: 'Quote under review', responsible: 'Ana (buyer)', nextAction: 'Waiting for the buyer', gaps: mine === 'C' ? 3 : 0 });
      expect(r.body).not.toContain('Quotes under review');
      expectNothingOf(r.body, other, '/api/cases');
    });

    it(`${me}: GET /api/cases/:id is the supplier view with the own invitation's version [T1; contract 6.2, 6.6]`, async () => {
      const r = await c.get(`/api/cases/${CASE_1}`);
      expect(r.status).toBe(200);
      const body = r.json();
      expect(body.role).toBe('supplier');
      expect(body.case.status).toBe('Quote under review');
      const [inv] = await t.sqlAdmin('select version from invitations where id = $1', [ids[mine].invitation]);
      expect(body.case.version).toBe(inv.version);
      expect(Object.keys(body.can).sort()).toEqual(['revise', 'submit', 'withdraw']);
      expectNothingOf(r.body, other, '/api/cases/:id');
    });

    it(`${me}: the case page shows the own quote and nothing of ${other} (no name, price, block or invite list) [T1 case page; instruction Task 7]`, async () => {
      const r = await c.get(`/cases/${CASE_1}`);
      expect(r.status).toBe(200);
      expect(r.body).toContain(mine === 'B' ? '49,750.20' : '49,650.30');
      expect(r.body).toContain('Quote under review');
      expect(r.body).not.toContain(`data-testid="quote-block-${other}"`);
      expect(r.body).not.toContain('Quotes under review');
      expectNothingOf(r.body, other, '/cases/:id');
    });

    it(`${me}: GET /api/cases/:id/rfq gives the lot and the own invitation, never the invitation list [T1; 4.1 "own invitation only"; contract 6.6]`, async () => {
      const r = await c.get(`/api/cases/${CASE_1}/rfq`);
      expect(r.status).toBe(200);
      const body = r.json();
      expect(body.rfq).toMatchObject({ metal: 'Gold bars', fineG: '999.000', region: 'Region North', currency: 'SYN', quoteDeadline: 'D2 17:00', decideBy: 'D4 17:00' });
      expect(body.invitation.id).toBe(ids[mine].invitation);
      expect(body).not.toHaveProperty('invitations');
      expect(body).not.toHaveProperty('draftInvitees');
      expectNothingOf(r.body, other, '/api/cases/:id/rfq');
    });

    it(`${me}: GET /api/cases/:id/quotes lists exactly the own quote [T1 API; contract 6.6]`, async () => {
      const r = await c.get(`/api/cases/${CASE_1}/quotes`);
      expect(r.status).toBe(200);
      const quotes = r.json().quotes;
      expect(quotes.map((q: any) => q.id)).toEqual([ids[mine].quote]);
      expect(quotes[0].supplierOrgId).toBe(ORG[mine]);
      expectNothingOf(r.body, other, '/api/cases/:id/quotes');
    });

    it(`${me}: the own quote, revisions and gaps open by id [contract 6.6 "only its own"]`, async () => {
      expect((await c.get(`/api/quotes/${ids[mine].quote}`)).status).toBe(200);
      for (const id of ids[mine].revisions) expect((await c.get(`/api/revisions/${id}`)).status).toBe(200);
      for (const id of ids[mine].gaps) expect((await c.get(`/api/gaps/${id}`)).status).toBe(200);
    });

    it(`${me}: a direct link to ${other}'s quote id → 404 [T1 direct link; BLUEPRINT ch. 5]`, async () => {
      expectError(await c.get(`/api/quotes/${ids[other].quote}`), 404, 'not_found');
    });

    it(`${me}: a direct link to each of ${other}'s revision ids → 404 [T1 direct link]`, async () => {
      for (const id of ids[other].revisions) expectError(await c.get(`/api/revisions/${id}`), 404, 'not_found');
    });

    it(`${me}: a direct link to each of ${other}'s gap ids → 404 [T1 direct link]`, async () => {
      expect(ids[other].gaps.length).toBeGreaterThan(0);
      for (const id of ids[other].gaps) expectError(await c.get(`/api/gaps/${id}`), 404, 'not_found');
    });

    it(`${me}: ${other}'s hidden quote and a quote id that does not exist give the same answer (no existence oracle) [BLUEPRINT ch. 5]`, async () => {
      const hidden = await c.get(`/api/quotes/${ids[other].quote}`);
      const missing = await c.get('/api/quotes/00000000-0000-4000-8000-00000000dead');
      expect(hidden.status).toBe(404);
      expect(hidden.body).toBe(missing.body);
    });

    it(`${me}: the audit view holds only the own organization's actions [T1 audit view; 4.1; contract 6.6]`, async () => {
      const r = await c.get(`/api/cases/${CASE_1}/audit`);
      expect(r.status).toBe(200);
      const events = r.json().events;
      expect(events.length).toBeGreaterThan(0);
      expect([...new Set(events.map((e: any) => e.actorOrg))]).toEqual([mine]);
      expect(events.map((e: any) => e.action)).not.toContain('rfq.publish'); // the buyer's action
      expectNothingOf(r.body, other, '/api/cases/:id/audit');
    });

    it(`${me}: the case events hold nothing about ${other} (own quote events and general case events only) [contract 6.6 /events; data model outbox_events.supplier_org_id]`, async () => {
      const r = await c.get(`/api/cases/${CASE_1}/events`);
      expect(r.status).toBe(200);
      const types = r.json().events.map((e: any) => e.type);
      // B: submitted + revised; C: submitted. Never the other's.
      expect(types.filter((x: string) => x === 'quote.submitted').length).toBe(1);
      expect(types.filter((x: string) => x === 'quote.revised').length).toBe(mine === 'B' ? 1 : 0);
      expectNothingOf(r.body, other, '/api/cases/:id/events');
    });

    it(`${me}: /api/me carries nothing of ${other} [T1]`, async () => {
      expectNothingOf((await c.get('/api/me')).body, other, '/api/me');
    });

    it(`${me}: RLS: quotes, revisions, gaps, invitations and assignments read as ${mine} are exactly ${mine}'s rows; 0 foreign rows [T1 database level; 4.3; data model RLS]`, async () => {
      const own = ids[mine]; const foreign = ids[other];
      expect((await t.sqlAs(me, 'select id from quotes')).map((r: any) => r.id)).toEqual([own.quote]);
      expect((await t.sqlAs(me, 'select id from quote_revisions')).map((r: any) => r.id).sort()).toEqual([...own.revisions].sort());
      expect((await t.sqlAs(me, 'select id from gaps')).map((r: any) => r.id).sort()).toEqual([...own.gaps].sort());
      expect((await t.sqlAs(me, 'select id from invitations')).map((r: any) => r.id)).toEqual([own.invitation]);
      expect(await t.sqlAs(me, 'select id from quotes where id = $1', [foreign.quote])).toEqual([]);
      expect(await t.sqlAs(me, 'select id from quote_revisions where id = any($1)', [foreign.revisions])).toEqual([]);
      expect(await t.sqlAs(me, 'select id from gaps where id = any($1)', [foreign.gaps])).toEqual([]);
      expect(await t.sqlAs(me, 'select id from invitations where id = $1', [foreign.invitation])).toEqual([]);
      expect(await t.sqlAs(me, 'select * from case_assignments where org_id <> $1', [ORG[mine]])).toEqual([]);
      expect(await t.sqlAs(me, 'select * from rfq_draft_invitees')).toEqual([]);
    });

    it(`${me}: RLS: the case row itself is not readable by a supplier; supplier_cases gives one row [data model "A supplier never reads the case row"]`, async () => {
      expect(await t.sqlAs(me, 'select * from cases')).toEqual([]);
      const rows = await t.sqlAs(me, 'select * from supplier_cases');
      expect(rows.length).toBe(1);
      expect(rows[0].case_id).toBe(CASE_1);
    });

    it(`${me}: RLS: audit and outbox rows read as ${mine} never belong to another organization [T1 database level; data model RLS]`, async () => {
      const audit = await t.sqlAs(me, 'select actor_org_id from audit_events');
      expect(audit.length).toBeGreaterThan(0);
      expect(audit.filter((r: any) => r.actor_org_id !== ORG[mine])).toEqual([]);
      const outbox = await t.sqlAs(me, 'select type, supplier_org_id from outbox_events');
      expect(outbox.filter((r: any) => r.supplier_org_id !== null && r.supplier_org_id !== ORG[mine])).toEqual([]);
    });
  });
}

// Bo (B, no assignment), Dev (D, approved, not invited). Bea (B admin), Rui and Rhea are added: 4.1 "Org admin: only with a case assignment".
for (const p of ['bo', 'dev', 'bea', 'rui', 'rhea'] as Persona[]) {
  describe(`T1 ${p} sees nothing: 404 everywhere, empty lists`, () => {
    let c: Client;
    beforeAll(async () => { c = await t.as(p); });

    it(`${p}: GET /api/cases is an empty list and the desk shows no case [T1 "empty lists"; contract 6.6]`, async () => {
      const r = await c.get('/api/cases');
      expect(r.status).toBe(200);
      expect(r.json()).toEqual({ cases: [] });
      const desk = await c.get('/desk');
      expect(desk.status).toBe(200);
      expect(desk.body).not.toContain(CASE_1);
      for (const f of [...SECRETS.B.figures, ...SECRETS.C.figures]) expect(desk.body).not.toContain(f);
    });

    for (const path of ['', '/rfq', '/quotes', '/audit', '/events']) {
      it(`${p}: GET /api/cases/:id${path} → 404 with only the error object [T1; contract 6.6 "Anyone else"]`, async () => {
        expectError(await c.get(`/api/cases/${CASE_1}${path}`), 404, 'not_found');
      });
    }

    it(`${p}: direct links to B's and C's quote, revision and gap ids → 404 [T1; contract 6.6]`, async () => {
      for (const L of ['B', 'C'] as const) {
        expectError(await c.get(`/api/quotes/${ids[L].quote}`), 404, 'not_found');
        for (const id of ids[L].revisions) expectError(await c.get(`/api/revisions/${id}`), 404, 'not_found');
        for (const id of ids[L].gaps) expectError(await c.get(`/api/gaps/${id}`), 404, 'not_found');
      }
    });

    it(`${p}: the case page is a 404 page with no lot, name or figure [T1; contract 4]`, async () => {
      const r = await c.get(`/cases/${CASE_1}`);
      expect(r.status).toBe(404);
      for (const s of ['Gold bars', 'Region North', '999.000', ORG_NAME.C, ...SECRETS.B.figures, ...SECRETS.C.figures]) expect(r.body).not.toContain(s);
    });

    it(`${p}: RLS: 0 rows in every m2 table and in cases, assignments, audit and outbox of the case [T1 database level; data model RLS]`, async () => {
      for (const tb of ['rfqs', 'rfq_draft_invitees', 'invitations', 'quotes', 'quote_revisions', 'gaps', 'cases', 'supplier_cases']) {
        expect(await t.sqlAs(p, `select * from ${tb}`), tb).toEqual([]);
      }
      expect(await t.sqlAs(p, 'select * from case_assignments where case_id = $1', [CASE_1])).toEqual([]);
      expect(await t.sqlAs(p, 'select * from audit_events where case_id = $1', [CASE_1])).toEqual([]);
      expect(await t.sqlAs(p, 'select * from outbox_events where case_id = $1', [CASE_1])).toEqual([]);
    });
  });
}

describe('T1 signed out: nothing', () => {
  it('every m2 read route is 404 without a session [contract 2.2 "not signed in"]', async () => {
    const anon = t.anonymous();
    for (const path of [`/api/cases/${CASE_1}/rfq`, `/api/cases/${CASE_1}/quotes`, `/api/quotes/${ids.B.quote}`, `/api/revisions/${ids.C.revisions[0]}`, `/api/gaps/${ids.C.gaps[0]}`, '/api/tower/orgs']) {
      expectError(await anon.get(path), 404, 'not_found');
    }
  });
});

describe('T1 Priya (operator): metadata only, no price or term', () => {
  let priya: Client;
  // prices, totals, freight, insurance and tax terms, price basis, and the lot's terms
  const TERMS = [...SECRETS.B.figures, ...SECRETS.C.figures, 'in freight', 'included in price', 'per fine gram', 'Gold bars', 'Region North', '999.000', '1000.000', '1,000.000'];
  beforeAll(async () => { priya = await t.as('priya'); });

  for (const path of ['/tower', '/tower/audit', '/api/tower/cases', '/api/tower/audit', '/api/tower/orgs']) {
    it(`Priya: ${path} answers 200 and carries no price or term [T1 "no price or term on any operator screen"; T20; contract 6.6]`, async () => {
      const r = await priya.get(path);
      expect(r.status).toBe(200);
      for (const s of TERMS) expect(r.body, `${path} contains ${s}`).not.toContain(s);
      for (const id of [...ids.B.revisions, ...ids.C.revisions, ids.B.quote, ids.C.quote]) expect(r.body).not.toContain(id);
    });
  }

  it('Priya: the control tower API shows the case as metadata: status, responsible, deadline D2 17:00, gaps 3 [instruction Design "deadline and gap count filled in"; contract 6.2 status table]', async () => {
    const cases = (await priya.get('/api/tower/cases')).json().cases;
    expect(cases.length).toBe(1);
    expect(cases[0]).toMatchObject({ caseId: CASE_1, status: 'Quotes under review', responsible: 'Ana (A)', gaps: 3 });
    expect(JSON.stringify(cases[0].deadline)).toMatch(/D2 17:00|2027-01-06T17:00/);
    expect(Object.keys(cases[0]).sort()).toEqual(['caseId', 'deadline', 'gaps', 'responsible', 'stalled', 'status', 'version']);
  });

  it('Priya: the case, its request, quotes and direct ids are 404 for the operator; her case list is empty [contract 6.6 "Anyone else"; A18]', async () => {
    expect((await priya.get('/api/cases')).json()).toEqual({ cases: [] });
    for (const path of [`/api/cases/${CASE_1}`, `/api/cases/${CASE_1}/rfq`, `/api/cases/${CASE_1}/quotes`, `/api/quotes/${ids.B.quote}`, `/api/revisions/${ids.B.revisions[0]}`, `/api/gaps/${ids.C.gaps[0]}`]) {
      expectError(await priya.get(path), 404, 'not_found');
    }
    expect((await priya.get(`/cases/${CASE_1}`)).status).toBe(404);
  });

  for (const tb of ['rfqs', 'rfq_draft_invitees', 'invitations', 'quotes', 'quote_revisions', 'gaps', 'cases', 'audit_events', 'outbox_events']) {
    it(`Priya's database role has no grant on ${tb} (the query is refused) [T1 "or in her database role"; 4.3 "Operator metadata only"; data model]`, async () => {
      let err: any = null; let rows: any[] | null = null;
      try { rows = await t.sqlOperator(`select * from ${tb}`); } catch (e) { err = e; }
      expect(rows, `pmgt_operator could read ${tb}`).toBeNull();
      expect(String(err?.message ?? err)).toMatch(/permission denied/i);
    });
  }

  it('Priya\'s database role reads the three metadata views, whose columns hold no price, term, reason or payload [data model Views; contract 6.6]', async () => {
    const cm = await t.sqlOperator('select * from case_metadata');
    expect(cm.length).toBe(1);
    expect(Object.keys(cm[0]).sort()).toEqual(['case_id', 'deadline', 'next_action_changed_at', 'open_gaps', 'responsible', 'stalled', 'status', 'version']);
    expect(cm[0].open_gaps).toBe(3);
    const am = await t.sqlOperator('select * from audit_metadata');
    expect(am.length).toBeGreaterThan(0);
    expect(Object.keys(am[0]).sort()).toEqual(['action', 'actor', 'actor_org', 'at', 'case_id', 'id', 'result']);
    const om = await t.sqlOperator('select * from org_metadata');
    expect(Object.keys(om[0]).sort()).toEqual(['id', 'kind', 'letter', 'name', 'status']);
    const all = JSON.stringify([cm, am, om]);
    for (const s of TERMS) expect(all).not.toContain(s);
  });
});
