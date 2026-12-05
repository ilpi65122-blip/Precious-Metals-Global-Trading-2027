import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';

describe('smoke: the m1 walkthrough through the HTTP routes', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });

  it('walks Task steps 2 to 8', async () => {
    const anon = t.anonymous();
    const home = await anon.get('/');
    expect(home.body).toContain('A proposed wholesale quotation service for invited bullion buyers and suppliers. Demo with synthetic data.');
    expect(home.body).toContain('Illustration only. Not inventory, not a supplier, not an office.');
    expect((await anon.get('/static/sunset-waterfront.png')).status).toBe(200);
    expect((await anon.get('/sign-in')).body).toContain('No passwords: this is a synthetic demo.');

    const ana = await t.as('ana');
    expect((await ana.get('/desk')).body).toContain('No cases');
    const open = await ana.post('/api/actions', { action: 'case.open' });
    expect(open.status).toBe(200);
    expect(open.json().caseId).toBe('PMGT-2027-001');
    const page = await ana.get('/cases/PMGT-2027-001');
    expect(page.body).toContain('Publish request (comes in m2)');
    expect(page.body).toContain('v1');
    const second = await ana.postForm('/desk/cases', { idempotencyKey: 'k1' });
    expect(second.headers.location).toBe('/cases/PMGT-2027-002');
    const cancel = await ana.postForm('/cases/PMGT-2027-002/cancel', { expectedVersion: '1', reason: 'test' });
    expect(cancel.status).toBe(303);
    const c2 = (await ana.get('/api/cases/PMGT-2027-002')).json();
    expect(c2.case.status).toBe('Cancelled'); expect(c2.case.version).toBe(2); expect(c2.can.cancel).toBe(false);

    for (const p of ['ben', 'bo', 'dev'] as const) {
      const c = await t.as(p);
      expect((await c.get('/desk')).body).toContain('No cases');
      expect((await c.get('/cases/PMGT-2027-001')).status).toBe(404);
    }

    const ben = await t.as('ben');
    const bea = await t.as('bea');
    const rev = await bea.postForm(`/org/members/${t.personas.ben.membershipId}/revoke`, { expectedVersion: '1', reason: 'left the company' });
    expect(rev.headers.location).toBe('/org?done=1');
    const next = await ben.get('/desk');
    expect(next.headers.location).toBe('/sign-in?ended=1');
    expect((await ben.get('/sign-in?ended=1')).body).toContain('Your access has ended.');

    const priya = await t.as('priya');
    const tower = await priya.get('/tower');
    expect(tower.status).toBe(200);
    expect(tower.body).toContain('PMGT-2027-001');
    expect(tower.body).toContain('No prices, terms, notes or messages here.');
    const clock = await priya.postForm('/tower/clock', { expectedVersion: '1', hours: '24' });
    expect(clock.status).toBe(303);
    expect((await priya.get('/api/clock')).json().label).toBe('D1 09:00');
    expect((await priya.postForm('/tower/reset')).status).toBe(303);
    expect((await priya.get('/api/tower/cases')).json().cases).toEqual([]);
    expect((await priya.get('/api/clock')).json().label).toBe('D0 09:00');
  });
});
