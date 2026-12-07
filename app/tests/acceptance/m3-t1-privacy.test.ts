// T1, the m3 rows: suppliers and outsiders see no comparison, no snapshot and no foreign correction (design review part
// 5.1 T1; 3.4 "Hidden from each supplier: whether others were invited, any other price, any other supplier's name";
// 4.1 permissions; 4.3 "Tenant isolation (second layer)", "Operator metadata only"; m3 job file Task 5 and 8, Output T1;
// contract 7.3 Reads, 7.1 "correction.requested (about that supplier only)"; data model m3 row-level security).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { ALL_PERSONAS, type Persona, expectError } from './helpers.js';
import { CASE_1, ORG, ok, playStory, buyerAct, expectDbRefuses } from './m2-helpers.js';
import { REASON, text, snap, correct, walk } from './m3-helpers.js';

const B_REASON = 'Synthetic: please restate the freight for Quillstone.';

describe('T1 m3: who can read the comparison, the snapshots and a correction', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client; let s: Awaited<ReturnType<typeof playStory>>;
  let snapshotId = ''; let correctionC = '';
  beforeAll(async () => {
    t = await createTestApp(); s = await playStory(t); ({ ana, ben, cara } = s);
    snapshotId = (await ok(snap(t, ana))).result.snapshotId;
    correctionC = (await ok(correct(t, ana, s.c1.revisionId, REASON))).result.correctionId;
  });
  afterAll(async () => { await t.close(); });

  it('Ana reads the comparison and the snapshot (200) [contract 7.3 Reads "Buyer"]', async () => {
    expect((await ana.get(`/api/cases/${CASE_1}/comparison`)).status).toBe(200);
    expect((await ana.get(`/api/snapshots/${snapshotId}`)).status).toBe(200);
  });

  for (const p of ALL_PERSONAS.filter((x) => x !== 'ana')) {
    it(`${p} gets 404 on GET /api/cases/:id/comparison, with no data [contract 7.3 "Invited supplier 404 · Anyone else 404"; job file Task 8]`, async () => {
      const r = await (await t.as(p)).get(`/api/cases/${CASE_1}/comparison`);
      expectError(r, 404, 'not_found');
      expect(r.body).not.toMatch(/columns|knownTotal|49\./);
    });
    it(`${p} gets 404 on GET /api/snapshots/:id, with no data [contract 7.3; 4.3 snapshots "buyer only"]`, async () => {
      const r = await (await t.as(p)).get(`/api/snapshots/${snapshotId}`);
      expectError(r, 404, 'not_found');
      expect(r.body).not.toMatch(/figures|revisionIds|49\./);
    });
  }

  it('signed out: 404 on the comparison and on the snapshot [contract 2.2 "not signed in"]', async () => {
    expectError(await t.anonymous().get(`/api/cases/${CASE_1}/comparison`), 404, 'not_found');
    expectError(await t.anonymous().get(`/api/snapshots/${snapshotId}`), 404, 'not_found');
  });

  it('an unknown snapshot id is 404 for Ana too, like a hidden one [contract 2.2]', async () => {
    expectError(await ana.get('/api/snapshots/00000000-0000-4000-8000-00000000dead'), 404, 'not_found');
  });

  const BEN_ROUTES = ['/api/cases', `/api/cases/${CASE_1}`, `/api/cases/${CASE_1}/rfq`, `/api/cases/${CASE_1}/quotes`, `/api/cases/${CASE_1}/audit`, `/api/cases/${CASE_1}/events`, '/api/me', '/desk', `/cases/${CASE_1}`];
  for (const url of BEN_ROUTES) {
    it(`Ben never sees Cara's correction on ${url}: no reason, no correction id, no C revision, no "Velmora", no snapshot [T1; contract 7.3 "only on its own revisions"; 3.4 "Hidden from each supplier"]`, async () => {
      const r = await ben.get(url);
      expect(r.status).toBe(200);
      for (const secret of [REASON, 'Please state freight', correctionC, s.c1.revisionId, s.c1.quoteId, snapshotId, 'Velmora', 'Cara', '49.70', '49650', '49,650', 'S-1', 'correction.request']) expect(r.body, secret).not.toContain(secret);
    });
  }

  it('Ben\'s own case view is unchanged by Cara\'s correction: "Quote under review", his own revisions have `correction: null` [contract 7.3]', async () => {
    expect((await ben.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Quote under review', responsible: 'Ana (buyer)', gaps: 0 });
    const q = (await ben.get(`/api/cases/${CASE_1}/quotes`)).json().quotes;
    expect(q).toHaveLength(1);
    for (const r of q[0].revisions) expect(r.correction).toBeNull();
    expect(text((await ben.get(`/cases/${CASE_1}`)).body)).not.toContain('Correction requested');
  });

  it('Ben gets 404 on Cara\'s revision, quote and gaps by direct id [T1 "direct revision id"; contract 6.6]', async () => {
    expectError(await ben.get(`/api/revisions/${s.c1.revisionId}`), 404, 'not_found');
    expectError(await ben.get(`/api/quotes/${s.c1.quoteId}`), 404, 'not_found');
    const [g] = await t.sqlAdmin('select id from gaps where revision_id = $1 limit 1', [s.c1.revisionId]);
    expectError(await ben.get(`/api/gaps/${g.id}`), 404, 'not_found');
  });

  it('Cara sees her own correction, and nothing of the comparison, the snapshot or Ben on her page and API [job file Task 5 "She sees nothing of the comparison or of Ben"]', async () => {
    const page = (await cara.get(`/cases/${CASE_1}`)).body;
    expect(text(page)).toContain(REASON);
    for (const url of ['/api/cases', `/api/cases/${CASE_1}`, `/api/cases/${CASE_1}/rfq`, `/api/cases/${CASE_1}/quotes`, `/api/cases/${CASE_1}/audit`, `/api/cases/${CASE_1}/events`, '/desk', `/cases/${CASE_1}`]) {
      const body = (await cara.get(url)).body;
      for (const secret of ['Quillstone', 'Ben', s.b2.revisionId, s.b1.revisionId, s.b2.quoteId, snapshotId, '49.80', '50.10', '49870', '49,870', 'data-testid="compare-', 'data-testid="reviewed"', 'S-1', 'Mark this comparison']) expect(body, `${url}: ${secret}`).not.toContain(secret);
    }
  });

  it('RLS: Ben reads 0 rows of `correction_requests` (the only row is about C) [T1; data model "supplier_org_id = app.org_id while invited"]', async () => {
    expect(await t.sqlAs('ben', 'select * from correction_requests')).toEqual([]);
    expect(await t.sqlAs('ben', 'select * from correction_requests where id = $1', [correctionC])).toEqual([]);
  });

  it('RLS: Cara reads her own correction row; Ana reads it too [data model m3 row-level security]', async () => {
    expect((await t.sqlAs('cara', 'select id, reason from correction_requests'))).toEqual([{ id: correctionC, reason: REASON }]);
    expect((await t.sqlAs('ana', 'select id from correction_requests'))).toEqual([{ id: correctionC }]);
  });

  for (const p of ALL_PERSONAS.filter((x) => x !== 'ana')) {
    it(`RLS: ${p} reads 0 rows of \`comparison_snapshots\`${p === 'cara' || p === 'ben' ? '' : ' and 0 rows of `correction_requests`'} [T1; data model "comparison_snapshots buyer only"]`, async () => {
      expect(await t.sqlAs(p, 'select * from comparison_snapshots')).toEqual([]);
      if (p !== 'cara' && p !== 'ben') expect(await t.sqlAs(p, 'select * from correction_requests')).toEqual([]);
    });
  }

  it('RLS: Ana reads her snapshot; the app role cannot write either table [data model "pmgt_app … SELECT only"]', async () => {
    expect((await t.sqlAs('ana', 'select id, seq from comparison_snapshots'))).toEqual([{ id: snapshotId, seq: 1 }]);
    let refused = 0;
    for (const sql of [`delete from comparison_snapshots`, `delete from correction_requests`, `update correction_requests set reason = 'synthetic'`]) { try { await t.sqlAs('ana', sql); } catch { refused++; } }
    expect(refused).toBe(3);
    expect((await t.sqlAdmin('select reason from correction_requests'))[0].reason).toBe(REASON);
  });

  const types = async (p: Persona) => (await t.sqlAs(p, 'select type from outbox_events')).map((r: any) => r.type);

  it('RLS: Ben does not read the `correction.requested` event about Cara; Cara reads her own [contract 7.1 "about that supplier only"; data model `outbox_events.supplier_org_id`]', async () => {
    expect(await types('ben')).not.toContain('correction.requested');
    expect(await types('cara')).toContain('correction.requested');
    expect((await t.sqlAdmin(`select supplier_org_id from outbox_events where type = 'correction.requested'`))).toEqual([{ supplier_org_id: ORG.C }]);
  });

  it('RLS: no supplier reads a `comparison.reviewed` event: that the buyer compared (and when) is hidden from suppliers [job file Task 5 "She sees nothing of the comparison", Task 8 "nothing of the comparison, the snapshots"; 3.4 "Hidden from each supplier: whether others were invited"]', async () => {
    for (const p of ['ben', 'cara', 'bo', 'bea', 'dev'] as const) expect(await types(p), p).not.toContain('comparison.reviewed');
  });

  it('API: Ben\'s and Cara\'s event lists hold no `comparison.reviewed` event [job file Task 5 and 8; contract 7.3 comparison and snapshots "Invited supplier 404"]', async () => {
    for (const c of [ben, cara]) expect((await c.get(`/api/cases/${CASE_1}/events`)).json().events.map((e: any) => e.type)).not.toContain('comparison.reviewed');
  });

  for (const p of ['bo', 'bea', 'dev', 'rui', 'rhea'] as const) {
    it(`${p} sees no case, no comparison and no reason: empty list, 404 on the case, its quotes and its page [T1; job file Task 8 "404, empty lists"]`, async () => {
      const c = await t.as(p);
      expect((await c.get('/api/cases')).json()).toEqual({ cases: [] });
      for (const url of [`/api/cases/${CASE_1}`, `/api/cases/${CASE_1}/quotes`, `/api/revisions/${s.c1.revisionId}`]) expectError(await c.get(url), 404, 'not_found');
      const page = await c.get(`/cases/${CASE_1}`);
      expect(page.status).toBe(404);
      for (const secret of [REASON, 'Velmora', 'Quillstone Refining (B) r', '49.70', '49.80', 'S-1', 'GAP']) expect(page.body, secret).not.toContain(secret);
      expect((await c.get('/desk')).body).not.toContain(REASON);
    });
  }

  for (const url of ['/api/tower/cases', '/api/tower/audit', '/api/tower/orgs', '/tower', '/tower/audit']) {
    it(`Priya on ${url}: no price, term, reason or snapshot content [T1; 4.3 "Operator metadata only"; contract 7.3 "still carry no price, term or reason"]`, async () => {
      const r = await (await t.as('priya')).get(url);
      expect(r.status).toBe(200);
      for (const secret of [REASON, 'Please state', '49.70', '49.80', '49650', '49,650', '49870', '49,870', '120.00', 'in freight', 'per fine gram', correctionC, snapshotId, s.c1.revisionId]) expect(r.body, secret).not.toContain(secret);
    });
  }

  it('Priya: the tower case row keeps its m2 keys only and shows "Correction requested · Cara (C)", gaps 3 [contract 7.2; 4.3 `case_metadata`]', async () => {
    const cases = (await (await t.as('priya')).get('/api/tower/cases')).json().cases;
    expect(Object.keys(cases[0]).sort()).toEqual(['caseId', 'deadline', 'gaps', 'responsible', 'stalled', 'status', 'version']);
    expect(cases[0]).toMatchObject({ status: 'Correction requested', responsible: 'Cara (C)', gaps: 3 });
    const { keys } = walk((await (await t.as('priya')).get('/api/tower/audit')).json());
    expect(keys.filter((k) => /reason|payload|before|after|price|freight/i.test(k))).toEqual([]);
  });

  for (const table of ['comparison_snapshots', 'correction_requests']) {
    it(`the operator database role has no grant on \`${table}\` [T1; data model "The operator role has no grant on either"]`, async () => {
      let err: any = null;
      try { await t.sqlOperator(`select * from ${table}`); } catch (e) { err = e; }
      expect(err, `the operator could read ${table}`).not.toBeNull();
      expect(String(err.message ?? err)).toMatch(/permission denied/i);
    });
  }

  it('the operator views still carry no reason, price or term column [4.3 "Operator metadata only"]', async () => {
    const cm = await t.sqlOperator('select * from case_metadata');
    expect(Object.keys(cm[0]).sort()).toEqual(['case_id', 'deadline', 'next_action_changed_at', 'open_gaps', 'responsible', 'stalled', 'status', 'version']);
    const am = await t.sqlOperator('select * from audit_metadata');
    expect(JSON.stringify(am)).not.toContain(REASON);
    expect(Object.keys(am[0]).filter((k) => /reason|before|after|payload/i.test(k))).toEqual([]);
  });

  // from here the story moves on (order matters)
  it('with a correction on B as well: each supplier reads exactly its own row (RLS and API), never the other\'s reason [T1 "0 foreign rows in correction_requests"]', async () => {
    const correctionB = (await ok(correct(t, ana, s.b2.revisionId, B_REASON))).result.correctionId;
    expect(await t.sqlAs('ben', 'select id, reason from correction_requests')).toEqual([{ id: correctionB, reason: B_REASON }]);
    expect(await t.sqlAs('cara', 'select id, reason from correction_requests')).toEqual([{ id: correctionC, reason: REASON }]);
    expect(await t.sqlAs('ben', 'select 1 from correction_requests where supplier_org_id <> $1', [ORG.B])).toEqual([]);
    expect(await t.sqlAs('cara', 'select 1 from correction_requests where supplier_org_id <> $1', [ORG.C])).toEqual([]);
    const benPage = (await ben.get(`/cases/${CASE_1}`)).body;
    expect(text(benPage)).toContain(B_REASON);
    expect(benPage).not.toContain('Please state freight');
    const caraPage = (await cara.get(`/cases/${CASE_1}`)).body;
    expect(caraPage).not.toContain('restate the freight for Quillstone');
    expect((await cara.get(`/api/cases/${CASE_1}/quotes`)).body).not.toContain(correctionB);
    expect((await ben.get(`/api/cases/${CASE_1}/events`)).json().events.filter((e: any) => e.type === 'correction.requested')).toHaveLength(1);
    expect((await cara.get(`/api/cases/${CASE_1}/events`)).json().events.filter((e: any) => e.type === 'correction.requested')).toHaveLength(1);
  });

  it('Ben\'s and Cara\'s audit lists hold only their own organization\'s events: no `correction.request`, no `comparison.snapshot` [contract 6.6 "own organization\'s audit events"]', async () => {
    for (const c of [ben, cara]) {
      const actions = (await c.get(`/api/cases/${CASE_1}/audit`)).json().events.map((e: any) => e.action);
      expect(actions).not.toContain('correction.request');
      expect(actions).not.toContain('comparison.snapshot');
    }
  });

  it('after Ana revokes Velmora\'s invitation Cara reads nothing: 404 on the case, 0 rows of `correction_requests` (RLS), the reason is gone from her desk [3.3 G-Eligibility; data model "while invited"]', async () => {
    await ok(buyerAct(t, ana, 'invitation.revoke', { invitationId: s.invC, reason: 'synthetic revoke' }));
    expectError(await cara.get(`/api/cases/${CASE_1}`), 404, 'not_found');
    expectError(await cara.get(`/api/revisions/${s.c1.revisionId}`), 404, 'not_found');
    expect(await t.sqlAs('cara', 'select * from correction_requests')).toEqual([]);
    expect((await cara.get('/api/cases')).json()).toEqual({ cases: [] });
    expect((await cara.get('/desk')).body).not.toContain(REASON);
    // the buyer keeps the record
    expect(await t.sqlAs('ana', 'select id from correction_requests where id = $1', [correctionC])).toEqual([{ id: correctionC }]);
  });

  it('the app role cannot insert a snapshot or a correction, whoever asks [data model "no INSERT, UPDATE, DELETE grants at all"]', async () => {
    let refused = 0;
    for (const p of ['ana', 'ben'] as const) {
      try { await t.sqlAs(p, `insert into comparison_snapshots (id, case_id, rfq_id, seq, revision_ids, figures, hash, created_at, created_by) select gen_random_uuid(), case_id, rfq_id, 50, revision_ids, figures, 'synthetic', created_at, created_by from comparison_snapshots limit 1`); } catch { refused++; }
    }
    expect(refused).toBe(2);
    await expectDbRefuses(t, 'truncate comparison_snapshots');
  });
});
