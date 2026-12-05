// T22 revocation mid-session takes effect on the next request (design review part 5 T22, T3(b); 4.1 "Revoke member:
// own org only", "Revoked person: 404"; BLUEPRINT ch. 3 "Recheck on every read, write ..."; contract 2.1 membership.revoke,
// 2.2, 4 "A signed-in person whose membership was revoked"). SYNTHETIC DEMO: personas from contract section 1 only.
// Note: in m1 Ben has no case assignment (suppliers are assigned in m2), so the "assignments → revoked" cascade
// cannot be observed here; we test what m1 allows.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { CASE_1, expectError, counts, anaOpensCase } from './helpers.js';

const NOT_FOUND = { error: { status: 404, code: 'not_found', message: 'Not found' } };

describe('T22 Bea revokes Ben while he is signed in', () => {
  let t: TestApp;
  let benHtml: Client; // Ben's browser session for pages
  let benApi: Client;  // a second session of Ben, for API requests
  let bea: Client;

  beforeAll(async () => {
    t = await createTestApp();
    await anaOpensCase(t);
    benHtml = await t.as('ben');
    benApi = await t.as('ben');
    bea = await t.as('bea');
    expect((await benHtml.get('/desk')).status).toBe(200);
    expect((await benApi.get('/api/me')).status).toBe(200);
  });
  afterAll(async () => { await t.close(); });

  it('a revoke with no reason is 422 and changes nothing [contract 2.1 reason 1–500; 2.2 422]', async () => {
    const before = await counts(t);
    expectError(await bea.post('/api/actions', { action: 'membership.revoke', expectedVersion: 1, payload: { membershipId: t.personas.ben.membershipId } }), 422, 'invalid_input');
    expectError(await bea.post('/api/actions', { action: 'membership.revoke', expectedVersion: 1, payload: { membershipId: t.personas.ben.membershipId, reason: '' } }), 422, 'invalid_input');
    expectError(await bea.post('/api/actions', { action: 'membership.revoke', expectedVersion: 1, payload: { membershipId: t.personas.ben.membershipId, reason: 'x'.repeat(501) } }), 422, 'invalid_input');
    const after = await counts(t);
    expect(after.outbox).toBe(before.outbox);
    expect(after.auditDenied - before.auditDenied).toBe(3);
    const [m] = await t.sqlAdmin('select status, version from memberships where id = $1', [t.personas.ben.membershipId]);
    expect(m).toEqual({ status: 'active', version: 1 });
  });

  it('a revoke form with an empty reason is refused too (Organization console) [instruction Design "reason field"; contract 4]', async () => {
    const r = await bea.postForm(`/org/members/${t.personas.ben.membershipId}/revoke`, { expectedVersion: '1', reason: '' });
    expect(r.headers.location ?? '').not.toBe('/org?done=1');
    const [m] = await t.sqlAdmin('select status from memberships where id = $1', [t.personas.ben.membershipId]);
    expect(m.status).toBe('active');
  });

  it('Bea cannot revoke a member of another organization (Cara, C) → 404 [4.1 own org only; contract 2.2]', async () => {
    expectError(await bea.post('/api/actions', { action: 'membership.revoke', expectedVersion: 1, payload: { membershipId: t.personas.cara.membershipId, reason: 'synthetic' } }), 404, 'not_found');
    expectError(await bea.post('/api/actions', { action: 'membership.revoke', expectedVersion: 1, payload: { membershipId: t.personas.ana.membershipId, reason: 'synthetic' } }), 404, 'not_found');
    const rows = await t.sqlAdmin('select status from memberships where id in ($1, $2)', [t.personas.cara.membershipId, t.personas.ana.membershipId]);
    expect(rows.every((r: any) => r.status === 'active')).toBe(true);
  });

  it('Bea cannot revoke her own membership → 422 [contract 2.2 "revoking your own membership"]', async () => {
    expectError(await bea.post('/api/actions', { action: 'membership.revoke', expectedVersion: 1, payload: { membershipId: t.personas.bea.membershipId, reason: 'synthetic' } }), 422, 'invalid_input');
  });

  it('Bea revokes Ben with a reason → 200; membership revoked, reason stored [contract 2.1 membership.revoke]', async () => {
    const r = await bea.post('/api/actions', { action: 'membership.revoke', expectedVersion: 1, payload: { membershipId: t.personas.ben.membershipId, reason: 'synthetic: left the organization' } });
    expect(r.status).toBe(200);
    const [m] = await t.sqlAdmin('select status, version, revoke_reason, revoked_by from memberships where id = $1', [t.personas.ben.membershipId]);
    expect(m).toMatchObject({ status: 'revoked', version: 2, revoke_reason: 'synthetic: left the organization', revoked_by: t.personas.bea.userId });
    const list = (await bea.get('/api/org/members')).json().members;
    expect(list.find((x: any) => x.membershipId === t.personas.ben.membershipId).status).toBe('revoked');
  });

  it('revoking Ben again is 409 invalid_state [contract 2.2 "revoke a revoked membership"]', async () => {
    expectError(await bea.post('/api/actions', { action: 'membership.revoke', expectedVersion: 2, payload: { membershipId: t.personas.ben.membershipId, reason: 'again' } }), 409, 'invalid_state');
  });

  it('Ben\'s next API requests are 404 with only the error object (no data) [T22; contract 4 revoked → /api/* 404]', async () => {
    for (const url of ['/api/me', '/api/cases', `/api/cases/${CASE_1}`, '/api/clock']) {
      const r = await benApi.get(url);
      expect(r.status, url).toBe(404);
      expect(r.json(), url).toEqual(NOT_FOUND);
    }
    const act = await benApi.post('/api/actions', { action: 'case.open', payload: {} });
    expect(act.status).toBe(404);
    expect(act.json()).toEqual(NOT_FOUND);
  });

  it('Ben\'s next case page request is 404 with no data [T22; contract 4 revoked → /cases/* 404]', async () => {
    const r = await benApi.get(`/cases/${CASE_1}`);
    expect(r.status).toBe(404);
    expect(r.body).not.toContain('Draft');
  });

  it('Ben\'s next page request (/desk) goes to /sign-in?ended=1 and his cookie is cleared [T22; contract 4]', async () => {
    const r = await benHtml.get('/desk');
    expect(r.status).toBe(303);
    expect(r.headers.location).toBe('/sign-in?ended=1');
    expect(r.body).not.toContain('No cases');
    expect(benHtml.cookie).toBeNull();
  });

  it('/sign-in?ended=1 shows "Your access has ended." [T22; contract 4]', async () => {
    const r = await benHtml.get('/sign-in?ended=1');
    expect(r.status).toBe(200);
    expect(r.body).toContain('Your access has ended.');
  });

  it('Ben cannot sign in again: 303 to /sign-in?ended=1 and no cookie [contract 4 POST /sign-in]', async () => {
    const c = t.anonymous();
    const r = await c.postForm('/sign-in', { persona: 'ben' });
    expect(r.status).toBe(303);
    expect(r.headers.location).toBe('/sign-in?ended=1');
    expect(c.cookie).toBeNull();
    await expect(t.as('ben')).rejects.toThrow();
  });

  it('the revocation is audited once (ok) with one outbox event membership.revoked, no case [contract 2.1; instruction Working means 2]', async () => {
    const ok = await t.sqlAdmin(`select * from audit_events where action = 'membership.revoke' and result = 'ok'`);
    expect(ok.length).toBe(1);
    expect(ok[0].case_id).toBeNull();
    expect(ok[0].reason_text).toBe('synthetic: left the organization');
    const ob = await t.sqlAdmin(`select * from outbox_events where type = 'membership.revoked'`);
    expect(ob.length).toBe(1);
    expect(ob[0].case_id).toBeNull();
    expect(ob[0].case_version).toBeNull();
  });

  it('Bo (same org, not revoked) is unaffected [4.1]', async () => {
    const bo = await t.as('bo');
    expect((await bo.get('/api/me')).status).toBe(200);
  });

  it('RLS: Ben\'s database reads return no cases after revocation [data model RLS "active membership"]', async () => {
    expect(await t.sqlAs('ben', 'select * from cases')).toEqual([]);
  });
});
