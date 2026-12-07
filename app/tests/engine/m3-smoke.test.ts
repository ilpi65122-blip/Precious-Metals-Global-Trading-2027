// m3 engine smoke (written by the builder): snapshot, stale snapshot, correction loop, the correction window.
// SYNTHETIC DEMO figures (design review 3.2).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { loadSample } from '../../src/engine/sample.js';

let t: TestApp;
const C = 'PMGT-2027-001';
beforeAll(async () => { t = await createTestApp(); await loadSample(t.db, { userId: t.personas.priya.userId, orgId: t.personas.priya.orgId }); });
afterAll(async () => { await t.close(); });

const ver = async (c: any) => (await c.get(`/api/cases/${C}`)).json().case.version as number;
const act = async (c: any, action: string, payload: any) => c.post('/api/actions', { action, caseId: C, expectedVersion: await ver(c), payload });
const clockTo = async (mins: number) => {
  const priya = await t.as('priya');
  const k = (await t.sqlAdmin(`select version, (extract(epoch from current_at - epoch) / 60)::int as mins from demo_clock`))[0];
  expect((await priya.post('/api/actions', { action: 'clock.advance', expectedVersion: k.version, payload: { minutes: mins - k.mins } })).status).toBe(200);
};

describe('m3 smoke: compare and correct', () => {
  it('compares with gaps, snapshots, goes stale, and runs the correction loop', async () => {
    const ana = await t.as('ana'); const ben = await t.as('ben'); const cara = await t.as('cara');
    let cmp = (await ana.get(`/api/cases/${C}/comparison`)).json();
    expect(cmp.columns.map((x: any) => [x.letter, x.knownTotal, x.selectable])).toEqual([['B', '49870.20', 'yes'], ['C', null, 'yes, with 3 gaps to acknowledge']]);
    expect(cmp.reviewed).toBeNull();
    const s1 = await act(ana, 'comparison.snapshot', {});
    expect(s1.json().result).toMatchObject({ label: 'S-1', created: true });
    expect((await act(ana, 'comparison.snapshot', {})).json().result).toMatchObject({ label: 'S-1', created: false });
    expect((await ana.get(`/api/cases/${C}/comparison`)).json().reviewed).toMatchObject({ label: 'S-1', current: true });
    expect((await ben.get(`/api/cases/${C}/comparison`)).status).toBe(404);
    expect((await ben.get(`/api/snapshots/${s1.json().result.snapshotId}`)).status).toBe(404);

    const q = { currency: 'SYN', priceBasis: 'per fine gram', insurance: 'in freight', taxStatus: 'excluded', validUntil: 'D3 17:00' };
    expect((await act(ben, 'quote.revise', { ...q, unitPrice: '49.75', freight: '120.00' })).status).toBe(200);
    expect((await ana.get(`/api/cases/${C}/comparison`)).json().reviewed).toMatchObject({ label: 'S-1', current: false });
    expect((await ana.get(`/cases/${C}`)).body).toContain('A quote changed since you reviewed it');

    cmp = (await ana.get(`/api/cases/${C}/comparison`)).json();
    const cRev = cmp.columns[1].revision.id; const bOld = (await ana.get(`/api/cases/${C}/quotes`)).json().quotes[0].revisions[0].id;
    const r409 = await act(ana, 'correction.request', { revisionId: bOld, reason: 'x' });
    expect([r409.status, r409.json().error.message]).toEqual([409, 'Replaced by r3']);
    expect((await act(ana, 'correction.request', { revisionId: cRev })).status).toBe(422);
    expect((await act(ana, 'correction.request', { revisionId: cRev, reason: 'Please state freight, insurance and tax status.' })).status).toBe(200);
    const twice = await act(ana, 'correction.request', { revisionId: cRev, reason: 'again' });
    expect([twice.status, twice.json().error.message]).toEqual([409, 'Returned for correction']);
    expect((await ana.get(`/api/cases/${C}`)).json().case).toMatchObject({ status: 'Correction requested', responsible: 'Cara (C)', nextAction: 'Submit revised quote', gaps: 3 });
    expect((await cara.get(`/api/cases/${C}`)).json().case).toMatchObject({ status: 'Correction requested', responsible: 'Cara (you)', nextAction: 'Submit revised quote' });
    const page = (await cara.get(`/cases/${C}`)).body;
    expect(page).toContain('Please state freight, insurance and tax status.');
    expect(page).toContain('kept as submitted (returned, not selectable)');
    expect(page).not.toContain('Quillstone');
    expect((await ben.get(`/cases/${C}`)).body).not.toContain('Please state freight');

    // After the quote deadline a free revision is refused, an answer to the correction is not.
    await clockTo(2 * 1440 + 11 * 60); // D2 11:00, before C r1's validity ends
    expect((await act(cara, 'quote.revise', { ...q, unitPrice: '49.70', freight: '140.00' })).status).toBe(200);
    expect((await ana.get(`/api/cases/${C}`)).json().case).toMatchObject({ status: 'Revised quote under review', responsible: 'Ana (A)', nextAction: 'Compare and decide', gaps: 0 });
    cmp = (await ana.get(`/api/cases/${C}/comparison`)).json();
    expect(cmp.columns[1]).toMatchObject({ knownTotal: '49790.30', selectable: 'yes', history: ['r1 returned for correction'] });
    expect((await t.sqlAdmin(`select status from gaps order by status`)).map((g: any) => g.status)).toEqual(['closed_by_revision', 'closed_by_revision', 'closed_by_revision']);
  });

  it('an open correction can be answered after the quote deadline, and not after decide-by', async () => {
    const ana = await t.as('ana'); const ben = await t.as('ben');
    const b = (await ana.get(`/api/cases/${C}/comparison`)).json().columns[0];
    expect((await act(ana, 'correction.request', { revisionId: b.revision.id, reason: 'Please confirm the delivery terms.' })).status).toBe(200);
    await clockTo(2 * 1440 + 18 * 60); // D2 18:00, after the quote deadline
    const q = { currency: 'SYN', priceBasis: 'per fine gram', unitPrice: '49.75', freight: '120.00', insurance: 'in freight', taxStatus: 'excluded', validUntil: 'D5 17:00' };
    expect((await ben.get(`/api/cases/${C}`)).json().can).toMatchObject({ revise: true });
    expect((await act(ben, 'quote.revise', q)).status).toBe(200);
    const free = await act(ben, 'quote.revise', q);
    expect([free.status, free.json().error.message]).toEqual([409, 'Quote deadline passed']);
    const b2 = (await ana.get(`/api/cases/${C}/comparison`)).json().columns[0];
    expect((await act(ana, 'correction.request', { revisionId: b2.revision.id, reason: 'One more point.' })).status).toBe(200);
    await clockTo(4 * 1440 + 17 * 60); // D4 17:00 = decide-by
    const late = await ben.post('/api/actions', { action: 'quote.revise', caseId: C, expectedVersion: (await ben.get(`/api/cases/${C}`)).json().case.version, payload: q });
    expect([late.status, late.json().error.message]).toEqual([409, 'Decide-by passed']);
  });
});
