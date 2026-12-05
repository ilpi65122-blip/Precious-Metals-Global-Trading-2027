// T13 transition table: every m1 action has a generated "allowed" test for its role and a "denied" test
// for every other persona (design review part 5 T13; 3.1 "one transition table drives four things";
// contract 2.1 transition table, 2.2 error answers; instruction.md "Working means" 2 and 5).
// SYNTHETIC DEMO: personas from contract section 1 only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client, type Res } from '../../src/testing.js';
import { ALL_PERSONAS, CASE_1, type Persona, expectError, counts, lastAudit, lastOutbox, membershipVersion, clockRow, caseRow, anaOpensCase } from './helpers.js';

interface ActionSpec {
  action: string;
  section: string;
  allowed: Persona;
  /** Expected status for each other persona (contract 2.2: 404 when the target is hidden, 403 when visible but not permitted). */
  denied: Partial<Record<Persona, 403 | 404>>;
  /** Prepare a fresh app so the target exists (e.g. Ana's Draft case). */
  setup?: (t: TestApp) => Promise<void>;
  /** Send the action as `c` (actor `p`). */
  send: (t: TestApp, c: Client, p: Persona) => Promise<Res>;
  /** A snapshot of the target state, compared before/after a denied call. */
  state: (t: TestApp) => Promise<unknown>;
  /** Checks after the allowed call succeeded. */
  afterAllowed: (t: TestApp, r: Res) => Promise<void>;
  outboxType: string | null;
}

const others = (allowed: Persona, status: (p: Persona) => 403 | 404) =>
  Object.fromEntries(ALL_PERSONAS.filter((p) => p !== allowed).map((p) => [p, status(p)])) as Partial<Record<Persona, 403 | 404>>;

const B_MEMBERS: Persona[] = ['ben', 'bo', 'bea'];

// One table; all tests below are generated from it.
const TABLE: ActionSpec[] = [
  {
    action: 'case.open', section: 'contract 2.1 case.open (rfq.create); 2.2 "Bo or Dev calling case.open" = 403',
    allowed: 'ana',
    denied: others('ana', () => 403),
    send: (_t, c) => c.post('/api/actions', { action: 'case.open', payload: {} }),
    state: async (t) => (await t.sqlAdmin('select id from cases order by id')).map((r: any) => r.id),
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'case.open', caseId: CASE_1, caseVersion: 1 });
      const c = await caseRow(t, CASE_1);
      expect(c.status).toBe('Draft');
      expect(c.version).toBe(1);
      const a = await t.sqlAdmin('select * from case_assignments where case_id = $1', [CASE_1]);
      expect(a.length).toBe(1);
      expect(a[0].user_id).toBe(t.personas.ana.userId);
      expect(a[0].role).toBe('buyer');
      expect(a[0].status).toBe('active');
    },
    outboxType: 'case.opened',
  },
  {
    action: 'case.cancel', section: 'contract 2.1 case.cancel (active buyer assignment, from Draft); 2.2 hidden case = 404',
    allowed: 'ana',
    denied: others('ana', () => 404),
    setup: async (t) => { expect(await anaOpensCase(t)).toBe(CASE_1); },
    send: (_t, c) => c.post('/api/actions', { action: 'case.cancel', caseId: CASE_1, expectedVersion: 1, payload: { reason: 'synthetic test cancel' } }),
    state: async (t) => { const c = await caseRow(t, CASE_1); return [c.status, c.version]; },
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'case.cancel', caseId: CASE_1, caseVersion: 2 });
      const c = await caseRow(t, CASE_1);
      expect(c.status).toBe('Cancelled');
      expect(c.version).toBe(2);
    },
    outboxType: 'case.cancelled',
  },
  {
    action: 'membership.revoke', section: 'contract 2.1 membership.revoke (members.revoke, same org); 2.2 other org = 404, same org without permission = 403',
    allowed: 'bea',
    denied: others('bea', (p) => (B_MEMBERS.includes(p) ? 403 : 404)),
    // Target: Ben's membership; for Ben himself the target is Bo's (so the denial is about permission, not "own membership").
    send: async (t, c, p) => {
      const target = p === 'ben' ? t.personas.bo.membershipId : t.personas.ben.membershipId;
      return c.post('/api/actions', { action: 'membership.revoke', expectedVersion: await membershipVersion(t, target), payload: { membershipId: target, reason: 'synthetic test revoke' } });
    },
    state: async (t) => t.sqlAdmin('select id, status, version from memberships order by id'),
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'membership.revoke', caseId: null, caseVersion: null, targetVersion: 2 });
      const [m] = await t.sqlAdmin('select status, version, revoke_reason from memberships where id = $1', [t.personas.ben.membershipId]);
      expect(m.status).toBe('revoked');
      expect(m.version).toBe(2);
      expect(m.revoke_reason).toBe('synthetic test revoke');
    },
    outboxType: 'membership.revoked',
  },
  {
    action: 'clock.advance', section: 'contract 2.1 clock.advance (demo.control); 2.2 "anyone but Priya calling clock.advance" = 403',
    allowed: 'priya',
    denied: others('priya', () => 403),
    send: async (t, c) => c.post('/api/actions', { action: 'clock.advance', expectedVersion: (await clockRow(t)).version, payload: { hours: 24 } }),
    state: async (t) => { const r = await clockRow(t); return [new Date(r.current_at).toISOString(), r.version]; },
    afterAllowed: async (t, r) => {
      expect(r.json()).toMatchObject({ ok: true, action: 'clock.advance', caseId: null, caseVersion: null, targetVersion: 2 });
      const clk = await clockRow(t);
      expect(new Date(clk.current_at).toISOString()).toBe('2027-01-05T09:00:00.000Z');
      const c = await t.as('priya');
      expect((await c.get('/api/clock')).json().label).toBe('D1 09:00');
    },
    outboxType: 'clock.advanced',
  },
  {
    action: 'demo.reset', section: 'contract 2.1 demo.reset (demo.control, not through the engine); 2.2 = 403 for anyone but Priya',
    allowed: 'priya',
    denied: others('priya', () => 403),
    setup: async (t) => { expect(await anaOpensCase(t)).toBe(CASE_1); },
    send: (_t, c) => c.post('/api/demo/reset', {}),
    state: async (t) => (await t.sqlAdmin('select id from cases order by id')).map((r: any) => r.id),
    afterAllowed: async (t, r) => {
      expect(r.json()).toEqual({ ok: true });
      expect(await t.sqlAdmin('select id from cases')).toEqual([]);
      const clk = await clockRow(t);
      expect(new Date(clk.current_at).toISOString()).toBe('2027-01-04T09:00:00.000Z');
    },
    outboxType: null, // no outbox; audit history is gone after a reset
  },
];

describe('T13 transition table (generated allow/deny tests)', () => {
  for (const spec of TABLE) {
    describe(`${spec.action}`, () => {
      it(`ALLOWED: ${spec.allowed} may ${spec.action} → 200, one ok audit event, one outbox event [${spec.section}]`, async () => {
        const t = await createTestApp();
        try {
          await spec.setup?.(t);
          const c = await t.as(spec.allowed);
          const before = await counts(t);
          const r = await spec.send(t, c, spec.allowed);
          expect(r.status).toBe(200);
          await spec.afterAllowed(t, r);
          if (spec.outboxType) {
            const after = await counts(t);
            expect(after.auditOk - before.auditOk).toBe(1);
            expect(after.auditDenied - before.auditDenied).toBe(0);
            expect(after.outbox - before.outbox).toBe(1);
            const a = await lastAudit(t);
            expect(a.action).toBe(spec.action);
            expect(a.result).toBe('ok');
            expect(a.actor_user_id).toBe(t.personas[spec.allowed].userId);
            const o = await lastOutbox(t);
            expect(o.type).toBe(spec.outboxType);
          }
        } finally { await t.close(); }
      });

      describe('DENIED', () => {
        let t: TestApp;
        beforeAll(async () => { t = await createTestApp(); await spec.setup?.(t); });
        afterAll(async () => { await t.close(); });

        for (const [p, status] of Object.entries(spec.denied) as Array<[Persona, 403 | 404]>) {
          it(`DENIED: ${p} may not ${spec.action} → ${status}, one denied audit event, no outbox, nothing changed [${spec.section}]`, async () => {
            const c = await t.as(p);
            const stateBefore = await spec.state(t);
            const before = await counts(t);
            const r = await spec.send(t, c, p);
            expectError(r, status, status === 404 ? 'not_found' : 'forbidden');
            const after = await counts(t);
            expect(after.auditDenied - before.auditDenied).toBe(1);
            expect(after.auditOk - before.auditOk).toBe(0);
            expect(after.outbox - before.outbox).toBe(0);
            const a = await lastAudit(t);
            expect(a.result).toBe('denied');
            expect(a.action).toBe(spec.action);
            expect(a.status_code).toBe(status);
            expect(a.actor_user_id).toBe(t.personas[p].userId);
            expect(await spec.state(t)).toEqual(stateBefore);
          });
        }

        it(`DENIED: signed out may not ${spec.action} → 404, no outbox, nothing changed [contract 2.2 "not signed in"]`, async () => {
          const stateBefore = await spec.state(t);
          const before = await counts(t);
          const r = await spec.send(t, t.anonymous(), 'dev');
          expectError(r, 404, 'not_found');
          expect((await counts(t)).outbox).toBe(before.outbox);
          expect(await spec.state(t)).toEqual(stateBefore);
        });
      });
    });
  }
});

describe('T13 can{} flags and buttons follow the same table', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); expect(await anaOpensCase(t)).toBe(CASE_1); });
  afterAll(async () => { await t.close(); });

  const EXPECTED_CAN: Record<Persona, { openCase: boolean; revokeMembers: boolean; advanceClock: boolean; resetDemo: boolean; viewTower: boolean }> = Object.fromEntries(
    ALL_PERSONAS.map((p) => [p, { openCase: p === 'ana', revokeMembers: p === 'bea', advanceClock: p === 'priya', resetDemo: p === 'priya', viewTower: p === 'priya' }]),
  ) as any;

  for (const p of ALL_PERSONAS) {
    it(`/api/me can{} for ${p} matches the transition table [contract 3 /api/me; 2.1]`, async () => {
      const c = await t.as(p);
      const r = await c.get('/api/me');
      expect(r.status).toBe(200);
      expect(r.json().can).toMatchObject(EXPECTED_CAN[p]);
    });

    it(`/desk shows "Open a new case" only when can.openCase (${p}: ${EXPECTED_CAN[p].openCase}) [contract 4 /desk; instruction Design]`, async () => {
      const c = await t.as(p);
      const r = await c.get('/desk');
      if (p === 'priya') {
        expect(r.status).toBe(303);
        expect(r.headers.location).toBe('/tower');
        return;
      }
      expect(r.status).toBe(200);
      if (EXPECTED_CAN[p].openCase) expect(r.body).toContain('Open a new case');
      else expect(r.body).not.toContain('Open a new case');
      if (p === 'rui' || p === 'rhea') expect(r.body).toContain('Nothing here yet: the review queue comes later.');
    });

    it(`/org shows a Revoke form only for a person with members.revoke (${p}) [contract 4 /org; 4.1 "Revoke member: own org only"]`, async () => {
      const c = await t.as(p);
      const r = await c.get('/org');
      if (p === 'bea') {
        expect(r.status).toBe(200);
        expect(r.body).toContain('Revoke');
        expect(r.body).toContain(`/org/members/${t.personas.ben.membershipId}/revoke`);
        // own org only: no member of A, C, D or P
        expect(r.body).not.toContain(t.personas.ana.membershipId);
        expect(r.body).not.toContain(t.personas.cara.membershipId);
        expect(r.body).not.toContain('Dev Outsider');
      } else {
        expect(r.status).not.toBe(200);
        expect(r.body).not.toContain('/revoke');
      }
    });

    it(`/tower and its demo panel are for Priya only (${p}) [contract 4 /tower; 2.2 tower routes 404 without tower.view]`, async () => {
      const c = await t.as(p);
      const r = await c.get('/tower');
      if (p === 'priya') {
        expect(r.status).toBe(200);
        expect(r.body).toContain('/tower/clock');
        expect(r.body).toContain('/tower/reset');
      } else {
        expect(r.status).toBe(404);
        expect(r.body).not.toContain('/tower/clock');
        expect(r.body).not.toContain('/tower/reset');
        expectError(await c.get('/api/tower/cases'), 404, 'not_found');
        expectError(await c.get('/api/tower/audit'), 404, 'not_found');
      }
    });
  }

  it('the case page shows the cancel form only while Draft, and can.cancel follows [contract 3 /api/cases/:id, 4 /cases/:id]', async () => {
    const ana = await t.as('ana');
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().can).toMatchObject({ cancel: true });
    expect((await ana.get(`/cases/${CASE_1}`)).body).toContain(`/cases/${CASE_1}/cancel`);
    const r = await ana.postForm(`/cases/${CASE_1}/cancel`, { expectedVersion: '1', reason: 'synthetic' });
    expect(r.status).toBe(303);
    expect((await ana.get(`/api/cases/${CASE_1}`)).json().can).toMatchObject({ cancel: false });
    const page = await ana.get(`/cases/${CASE_1}`);
    expect(page.body).toContain('Cancelled');
    expect(page.body).not.toContain(`/cases/${CASE_1}/cancel`);
  });

  it('cancelling a Cancelled case is 409 invalid_state (state check) [contract 2.1 from Draft; 2.2 409]', async () => {
    const ana = await t.as('ana');
    expectError(await ana.post('/api/actions', { action: 'case.cancel', caseId: CASE_1, expectedVersion: 2, payload: {} }), 409, 'invalid_state');
  });

  it('demo.control is the only way to move the clock: Ana\'s form post to /tower/clock leaves the clock unchanged [contract 2.1 clock.advance]', async () => {
    const before = await clockRow(t);
    const ana = await t.as('ana');
    const r = await ana.postForm('/tower/clock', { hours: '24', expectedVersion: String(before.version) });
    expect([403, 404]).toContain(r.status);
    const after = await clockRow(t);
    expect(after.version).toBe(before.version);
    expect(new Date(after.current_at).toISOString()).toBe(new Date(before.current_at).toISOString());
  });

  it('an unknown action is 422 invalid_input [contract 2.2]', async () => {
    const ana = await t.as('ana');
    expectError(await ana.post('/api/actions', { action: 'case.teleport', payload: {} }), 422, 'invalid_input');
  });
});
