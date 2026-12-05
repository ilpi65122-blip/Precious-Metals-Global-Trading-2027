// m2 engine smoke (written by the builder): the sample story through the engine, then the expiry sweep.
// SYNTHETIC DEMO figures (design review 3.2).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { loadSample } from '../../src/engine/sample.js';
import { apply } from '../../src/engine/workflow.js';

let t: TestApp;
beforeAll(async () => { t = await createTestApp(); });
afterAll(async () => { await t.close(); });

const id = (p: 'priya' | 'ben' | 'cara' | 'ana') => ({ userId: t.personas[p].userId, orgId: t.personas[p].orgId });
const clockTo = async (label: string, mins: number) => {
  const c = (await t.sqlAdmin(`select version, (extract(epoch from current_at - epoch) / 60)::int as mins from demo_clock`))[0];
  await apply(t.db, { action: 'clock.advance', actor: id('priya'), expectedVersion: c.version, payload: { minutes: mins - c.mins } });
};

describe('m2 smoke: sample story and expiry', () => {
  it('plays steps 2 to 5 and leaves the case under review with 3 gaps', async () => {
    const r = await loadSample(t.db, id('priya'));
    expect(r.caseId).toBe('PMGT-2027-001');
    const c = (await t.sqlAdmin('select status, open_gaps, next_action, deadline from cases'))[0];
    expect(c.status).toBe('Quotes under review');
    expect(c.open_gaps).toBe(3);
    const revs = await t.sqlAdmin(`select revision_no, unit_price::text as p, goods_total::text as g, freight::text as f from quote_revisions order by submitted_at, revision_no`);
    expect(revs.map((x: any) => x.g)).toEqual(['50049.90', '49750.20', '49650.30']);
    expect(revs[2].f).toBeNull();
    expect((await t.sqlAdmin(`select fine_g::text as f from rfqs`))[0].f).toBe('999.000');
    expect((await t.sqlAdmin(`select count(*)::int as n from gaps where status = 'open'`))[0].n).toBe(3);
    expect((await t.sqlAdmin(`select count(*)::int as n from case_assignments where role = 'supplier'`))[0].n).toBe(2);
    await expect(loadSample(t.db, id('priya'))).rejects.toThrow('Reset the demo first');
  });

  it('expires C at D2 12:00, refuses late revisions, and expires the request at D3 17:00', async () => {
    await clockTo('D2 12:01', 2 * 1440 + 12 * 60 + 1);
    expect((await t.sqlAdmin(`select status from quotes where supplier_org_id = $1`, [t.personas.cara.orgId]))[0].status).toBe('expired');
    const c1 = (await t.sqlAdmin('select status, open_gaps from cases'))[0];
    expect(c1).toMatchObject({ status: 'Quotes under review', open_gaps: 0 });
    const inv = async (p: 'ben' | 'cara') => (await t.sqlAdmin('select version from invitations where supplier_org_id = $1', [t.personas[p].orgId]))[0].version;
    const q = { currency: 'SYN', priceBasis: 'per fine gram', unitPrice: '49.60', validUntil: 'D3 17:00' };
    await expect(apply(t.db, { action: 'quote.revise', caseId: 'PMGT-2027-001', actor: id('cara'), expectedVersion: await inv('cara'), payload: q })).rejects.toThrow('Quote expired');
    await clockTo('D2 17:30', 2 * 1440 + 17 * 60 + 30);
    await expect(apply(t.db, { action: 'quote.revise', caseId: 'PMGT-2027-001', actor: id('ben'), expectedVersion: await inv('ben'), payload: q })).rejects.toThrow('Quote deadline passed');
    await clockTo('D3 17:00', 3 * 1440 + 17 * 60);
    expect((await t.sqlAdmin('select status from cases'))[0].status).toBe('Expired');
    expect((await t.sqlAdmin('select status from rfqs'))[0].status).toBe('expired');
    const sys = await t.sqlAdmin(`select action from audit_events where reason_code = 'system.demo_clock' order by id`);
    expect(sys.map((x: any) => x.action)).toEqual(['quote.expire', 'quote.expire', 'rfq.expire']);
    expect((await t.sqlAdmin(`select count(*)::int as n from outbox_events where type in ('quote.expired', 'rfq.expired')`))[0].n).toBe(3);
  });
});
