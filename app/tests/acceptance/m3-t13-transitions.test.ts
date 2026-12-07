// T13, the m3 rows: `comparison.snapshot` and `correction.request` each have a generated "allowed" test for Ana and a
// "denied" test for every other persona and for signed out; the page buttons match can{} (design review part 5.1 T13;
// 3.1 "one transition table drives four things"; 4.1 permissions; m3 job file Output T13; contract 2.2 error answers,
// 7.1 transition table and "Denied: suppliers on these two actions → 403 …; everyone else → 404", 7.3 Pages and form
// routes). SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client, type Res } from '../../src/testing.js';
import { ALL_PERSONAS, type Persona, expectError } from './helpers.js';
import { CASE_1, ORG, LOT, B_R1, C_R1, C_FULL, act, ok, openCase, playStory, supplierAct, buyerAct, caseVersion, moveClockTo, auditCounts } from './m2-helpers.js';
import { REASON, comparison, correct, count, buyerCase, m3Snapshot } from './m3-helpers.js';

type Story = Awaited<ReturnType<typeof playStory>>;
interface Spec {
  action: string; outboxType: string;
  send: (t: TestApp, c: Client, s: Story) => Promise<Res>;
  afterAllowed: (t: TestApp, r: Res, s: Story) => Promise<void>;
}
const SUPPLIERS: Persona[] = ['ben', 'cara'];
const DENIED = Object.fromEntries(ALL_PERSONAS.filter((p) => p !== 'ana').map((p) => [p, SUPPLIERS.includes(p) ? 403 : 404])) as Record<Persona, 403 | 404>;

const TABLE: Spec[] = [
  {
    action: 'comparison.snapshot', outboxType: 'comparison.reviewed',
    send: async (t, c) => act(c, 'comparison.snapshot', { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: {} }),
    afterAllowed: async (t, r) => {
      expect(r.json().result).toMatchObject({ caseId: CASE_1, status: 'Quotes under review', label: 'S-1', created: true });
      expect(await count(t, 'comparison_snapshots')).toBe(1);
    },
  },
  {
    action: 'correction.request', outboxType: 'correction.requested',
    // every persona aims at C r1; so Ben tries another supplier's revision and Cara her own
    send: async (t, c, s) => act(c, 'correction.request', { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { revisionId: s.c1.revisionId, reason: REASON } }),
    afterAllowed: async (t, r, s) => {
      expect(r.json().result).toMatchObject({ caseId: CASE_1, status: 'Correction requested', revisionId: s.c1.revisionId, quoteStatus: 'correction_requested' });
      expect(await count(t, 'correction_requests')).toBe(1);
      expect((await t.sqlAdmin('select status from quotes where id = $1', [s.c1.quoteId]))[0].status).toBe('correction_requested');
    },
  },
];

describe('T13 m3 transition table: generated allowed and denied tests', () => {
  for (const spec of TABLE) {
    describe(spec.action, () => {
      let t: TestApp; let s: Story;
      beforeAll(async () => { t = await createTestApp(); s = await playStory(t); });
      afterAll(async () => { await t.close(); });

      for (const [p, status] of Object.entries(DENIED) as Array<[Persona, 403 | 404]>) {
        it(`DENIED: ${p} may not ${spec.action} → ${status}, one denied audit event, no outbox, nothing changed [contract 7.1 "${status === 403 ? 'suppliers on these two actions → 403' : 'everyone else → 404'}"; 2.2]`, async () => {
          const c = await t.as(p);
          const stateBefore = await m3Snapshot(t);
          const before = await auditCounts(t);
          const r = await spec.send(t, c, s);
          expectError(r, status, status === 404 ? 'not_found' : 'forbidden');
          const after = await auditCounts(t);
          expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 0, denied: 1, outbox: 0 });
          const [a] = await t.sqlAdmin('select * from audit_events order by id desc limit 1');
          expect([a.action, a.result, a.status_code, a.actor_user_id]).toEqual([spec.action, 'denied', status, t.personas[p].userId]);
          expect({ ...(await m3Snapshot(t)), audit_events: 0 }).toEqual({ ...stateBefore, audit_events: 0 });
        });
      }

      it(`DENIED: signed out may not ${spec.action} → 404, no outbox, nothing changed [contract 2.2 "not signed in"]`, async () => {
        const stateBefore = await m3Snapshot(t);
        expectError(await spec.send(t, t.anonymous(), s), 404, 'not_found');
        expect({ ...(await m3Snapshot(t)), audit_events: 0 }).toEqual({ ...stateBefore, audit_events: 0 });
      });

      it(`ALLOWED: ana may ${spec.action} → 200, one ok audit event, one "${spec.outboxType}" outbox event, case version + 1 [contract 7.1 "${spec.action}"]`, async () => {
        const ana = await t.as('ana');
        const v = await caseVersion(t);
        const before = await auditCounts(t);
        const r = await spec.send(t, ana, s);
        expect(r.status, r.body).toBe(200);
        expect(r.json()).toMatchObject({ ok: true, action: spec.action, caseId: CASE_1, caseVersion: v + 1 });
        const after = await auditCounts(t);
        expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 1, denied: 0, outbox: 1 });
        const [a] = await t.sqlAdmin('select * from audit_events order by id desc limit 1');
        expect([a.action, a.result, a.actor_user_id, a.case_id, a.case_version]).toEqual([spec.action, 'ok', t.personas.ana.userId, CASE_1, v + 1]);
        const [o] = await t.sqlAdmin('select * from outbox_events order by seq desc limit 1');
        expect([o.type, o.case_id, o.case_version]).toEqual([spec.outboxType, CASE_1, v + 1]);
        await spec.afterAllowed(t, r, s);
      });
    });
  }

  it('DENIED on a Draft case: nobody but Ana is assigned, so Ben and Cara get 404 (not 403) on both actions; Ana gets 409 [contract 2.2 "case not visible"; 7.1 "From"]', async () => {
    const t = await createTestApp();
    try {
      const ana = await openCase(t);
      for (const p of SUPPLIERS) for (const action of ['comparison.snapshot', 'correction.request']) {
        expectError(await act(await t.as(p), action, { caseId: CASE_1, expectedVersion: 1, payload: { revisionId: '00000000-0000-4000-8000-00000000dead', reason: REASON } }), 404, 'not_found');
      }
      expectError(await act(ana, 'comparison.snapshot', { caseId: CASE_1, expectedVersion: 1, payload: {} }), 409, 'invalid_state');
      expect(await count(t, 'comparison_snapshots')).toBe(0);
    } finally { await t.close(); }
  });
});

describe('T13 m3: can{} and the page buttons follow the same table', () => {
  let t: TestApp; let ana: Client; let ben: Client; let cara: Client; let c1 = ''; let b1 = '';
  beforeAll(async () => { t = await createTestApp(); ana = await openCase(t); });
  afterAll(async () => { await t.close(); });

  const forms = (body: string) => ({
    review: body.split(`action="/cases/${CASE_1}/comparison/review"`).length - 1,
    corrections: body.split(`action="/cases/${CASE_1}/corrections"`).length - 1,
  });
  const check = async (snapshot: boolean, requestCorrection: boolean, correctionForms: number) => {
    expect((await buyerCase(ana)).can).toMatchObject({ snapshot, requestCorrection });
    expect(forms((await ana.get(`/cases/${CASE_1}`)).body)).toEqual({ review: snapshot ? 1 : 0, corrections: correctionForms });
  };

  it('Draft: `can.snapshot` and `can.requestCorrection` false; no review button, no correction form [contract 7.1 "From"; 7 "two more flags"]', async () => {
    const can = (await buyerCase(ana)).can;
    expect(Object.keys(can)).toEqual(expect.arrayContaining(['snapshot', 'requestCorrection', 'cancel', 'saveRfq', 'publishRfq', 'invite', 'revokeInvitation', 'cancelRfq']));
    await check(false, false, 0);
  });

  it('Request issued (no quote yet): both false; no review button, no correction form [contract 7.1 "From"; "no live quote → 409"]', async () => {
    await ok(act(ana, 'rfq.publish', { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, invitees: [ORG.B, ORG.C] } }));
    await check(false, false, 0);
  });

  it('Quotes under review (B r1, C r1): both true; one review button and one "Request missing information from …" form per column [contract 7.3 Pages "per column that can be returned"]', async () => {
    ben = await t.as('ben'); cara = await t.as('cara');
    b1 = (await ok(supplierAct(ben, 'quote.submit', B_R1))).result.revisionId;
    c1 = (await ok(supplierAct(cara, 'quote.submit', C_R1))).result.revisionId;
    await check(true, true, 2);
    const page = (await ana.get(`/cases/${CASE_1}`)).body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(page).toContain('Request missing information from Velmora Metals (C)');
    expect(page).toContain('Request missing information from Quillstone Refining (B)');
    expect(page).toContain('Mark this comparison as reviewed as Ardent Vale Bullion (A)');
    expect((await comparison(ana)).columns.map((c: any) => c.canReturn)).toEqual([true, true]);
  });

  it('the suppliers\' can{} has no m3 buyer flag set and their pages show no review or correction form [contract 7.1 "Who may: buyer"; 6.2 "Supplier can{}"]', async () => {
    for (const c of [ben, cara]) {
      const can = (await c.get(`/api/cases/${CASE_1}`)).json().can;
      expect(can.snapshot ?? false).toBe(false);
      expect(can.requestCorrection ?? false).toBe(false);
      expect(forms((await c.get(`/cases/${CASE_1}`)).body)).toEqual({ review: 0, corrections: 0 });
    }
  });

  it('Correction requested (C r1 returned): both still true; the review button stays, only B\'s column has a correction form [contract 7.1 "same three"; 7.3 `canReturn`]', async () => {
    await ok(correct(t, ana, c1, REASON));
    expect((await buyerCase(ana)).case.status).toBe('Correction requested');
    await check(true, true, 1);
    expect((await comparison(ana)).columns.map((c: any) => [c.letter, c.canReturn])).toEqual([['B', true], ['C', false]]);
    const page = (await ana.get(`/cases/${CASE_1}`)).body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(page).toContain('Request missing information from Quillstone Refining (B)');
    expect(page).not.toContain('Request missing information from Velmora Metals (C)');
  });

  it('Correction requested, Cara\'s page: the revise form "Submit revision 2 as Velmora Metals (C)", `can.revise` true [contract 7.2 supplier\'s view; 3.4 sketch]', async () => {
    expect((await cara.get(`/api/cases/${CASE_1}`)).json().can).toMatchObject({ submit: false, revise: true });
    const body = (await cara.get(`/cases/${CASE_1}`)).body;
    expect(body).toContain(`action="/cases/${CASE_1}/quote"`);
    expect(body).toContain('name="do" value="revise"');
    expect(body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain('Submit revision 2 as Velmora Metals (C)');
  });

  it('Correction requested with every live quote returned: `can.snapshot` true, no column can be returned, no correction form [contract 7.3 `canReturn`; 7.1 "Returned for correction"]', async () => {
    await ok(correct(t, ana, b1, 'Synthetic: please restate the freight.'));
    expect((await comparison(ana)).columns.map((c: any) => c.canReturn)).toEqual([false, false]);
    expect((await buyerCase(ana)).can).toMatchObject({ snapshot: true });
    expect(forms((await ana.get(`/cases/${CASE_1}`)).body)).toEqual({ review: 1, corrections: 0 });
  });

  it('Revised quote under review (both answered): both true; two correction forms again [contract 7.1 "same three"; job file "once per revision"]', async () => {
    await ok(supplierAct(cara, 'quote.revise', C_FULL));
    await ok(supplierAct(ben, 'quote.revise', { ...B_R1, freight: '130.00' }));
    expect((await buyerCase(ana)).case.status).toBe('Revised quote under review');
    await check(true, true, 2);
  });

  it('Cancelled: both false; no review button, no correction form; both actions → 409 [contract 6.2 rfq.cancel "final"; 7.1 "From"]', async () => {
    await ok(buyerAct(t, ana, 'rfq.cancel', { reason: 'synthetic' }));
    expect((await buyerCase(ana)).case.status).toBe('Cancelled');
    await check(false, false, 0);
    expectError(await buyerAct(t, ana, 'comparison.snapshot', {}), 409, 'invalid_state');
    const cur = (await comparison(ana)).columns[1].revision.id;
    expectError(await correct(t, ana, cur, REASON), 409, 'invalid_state');
    expect(await count(t, 'comparison_snapshots')).toBe(0);
    expect(await count(t, 'correction_requests')).toBe(2);
  });
});

describe('T13 m3: an expired case offers nothing', () => {
  it('Expired (decide-by passed): `can.snapshot` and `can.requestCorrection` false; no review button, no correction form; both actions → 409 [contract 6.4; 7.1 "From"]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await moveClockTo(t, 'D4 17:00');
      const v = await buyerCase(s.ana);
      expect(v.case.status).toBe('Expired');
      expect(v.can).toMatchObject({ snapshot: false, requestCorrection: false });
      const body = (await s.ana.get(`/cases/${CASE_1}`)).body;
      expect(body).not.toContain(`action="/cases/${CASE_1}/comparison/review"`);
      expect(body).not.toContain(`action="/cases/${CASE_1}/corrections"`);
      expectError(await buyerAct(t, s.ana, 'comparison.snapshot', {}), 409, 'invalid_state');
      expectError(await correct(t, s.ana, s.b2.revisionId, REASON), 409, 'invalid_state');
      expect([await count(t, 'comparison_snapshots'), await count(t, 'correction_requests')]).toEqual([0, 0]);
    } finally { await t.close(); }
  });
});

describe('T13 m3: the HTML form routes are refused for the wrong persona, with nothing written', () => {
  let t: TestApp; let s: Story;
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); });
  afterAll(async () => { await t.close(); });

  const FORMS: Array<[string, string, (s: Story) => Record<string, string>]> = [
    ['POST /cases/:id/comparison/review', `/cases/${CASE_1}/comparison/review`, () => ({})],
    ['POST /cases/:id/corrections', `/cases/${CASE_1}/corrections`, (s) => ({ revisionId: s.c1.revisionId, reason: REASON })],
  ];
  for (const [name, url, fields] of FORMS) {
    for (const p of ['ben', 'cara', 'bo', 'dev', 'priya', 'anonymous'] as const) {
      it(`${name} as ${p}: no change (not a 200 page with data, no outbox event, no row touched) [contract 7.3 form routes; 6.7 "a refusal shows the reason, nothing saved"; 2.2]`, async () => {
        const c = p === 'anonymous' ? t.anonymous() : await t.as(p);
        const stateBefore = await m3Snapshot(t);
        const r = await c.postForm(url, { ...fields(s), expectedVersion: String(await caseVersion(t)) });
        expect(r.status).not.toBe(500);
        expect(r.status).not.toBe(200);
        expect(r.body).not.toContain('49.70');
        expect({ ...(await m3Snapshot(t)), audit_events: 0 }).toEqual({ ...stateBefore, audit_events: 0 });
      });
    }
  }
});
