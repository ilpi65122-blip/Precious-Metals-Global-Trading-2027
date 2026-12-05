// Shared helpers for the m2 acceptance tests (SYNTHETIC DEMO; synthetic personas, lot and prices only).
// Written from docs/api-contract.md section 6, docs/data-model.md "m2 tables" and the design review 3.2, 3.3, 4.x;
// not from the app code. Nothing here is used by the m1 tests.
import { expect } from 'vitest';
import type { TestApp, Client, Res } from '../../src/testing.js';
import { CASE_1, clockRow, type Persona } from './helpers.js';

export { CASE_1 };

// seed/cast.ts (contract section 1)
export const ORG = {
  A: '00000000-0000-4000-8000-00000000000a',
  B: '00000000-0000-4000-8000-00000000000b',
  C: '00000000-0000-4000-8000-00000000000c',
  D: '00000000-0000-4000-8000-00000000000d',
  P: '00000000-0000-4000-8000-0000000000ff',
} as const;
export const ORG_NAME = { A: 'Ardent Vale Bullion', B: 'Quillstone Refining', C: 'Velmora Metals', D: 'Tessaro Trading' } as const;

/** The lot of design review 3.2 / contract 6.5 (synthetic). */
export const LOT = {
  metal: 'Gold bars', grossG: '1000.000', fineness: '999.0', currency: 'SYN', priceBasis: 'per fine gram',
  region: 'Region North', deliveryFrom: 'D5', deliveryTo: 'D9', quoteDeadline: 'D2 17:00', decideBy: 'D4 17:00',
} as const;

/** The quote table of design review 3.2 / contract 6.5 (synthetic prices, never market prices). */
export const B_R1 = { currency: 'SYN', priceBasis: 'per fine gram', unitPrice: '50.10', freight: '150.00', insurance: 'in freight', taxStatus: 'excluded', validUntil: 'D3 17:00' };
export const B_R2 = { ...B_R1, unitPrice: '49.80', freight: '120.00' };
export const C_R1 = { currency: 'SYN', priceBasis: 'per fine gram', unitPrice: '49.70', validUntil: 'D2 12:00' }; // freight, insurance, tax left blank
export const C_FULL = { ...C_R1, freight: '140.00', insurance: 'in freight', taxStatus: 'excluded', validUntil: 'D3 17:00' };

const EPOCH = Date.parse('2027-01-04T00:00:00Z'); // D0 00:00 (contract 6.1)

/** "D2 17:00" or "D5" → ISO string. */
export function labelIso(label: string): string {
  const m = /^D(\d+)(?: (\d\d):(\d\d))?$/.exec(label);
  if (!m) throw new Error(`bad label ${label}`);
  return new Date(EPOCH + (Number(m[1]) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) * 60_000).toISOString();
}

export function act(c: Client, action: string, body: Record<string, unknown> = {}): Promise<Res> {
  return c.post('/api/actions', { action, ...body });
}

/** Move the demo clock to an exact label as Priya (contract 6.8). Returns the clock.advance answer. */
export async function moveClockTo(t: TestApp, label: string): Promise<Res> {
  const clk = await clockRow(t);
  const minutes = Math.round((Date.parse(labelIso(label)) - new Date(clk.current_at).getTime()) / 60_000);
  if (minutes <= 0) throw new Error(`clock is already at or after ${label}`);
  const priya = await t.as('priya');
  const r = await act(priya, 'clock.advance', { expectedVersion: clk.version, payload: { minutes } });
  expect(r.status, `clock.advance to ${label}: ${r.body}`).toBe(200);
  return r;
}

export async function caseVersion(t: TestApp, caseId = CASE_1): Promise<number> {
  const [r] = await t.sqlAdmin('select version from cases where id = $1', [caseId]);
  return r.version;
}

/** Ana opens PMGT-2027-001 (Draft, v1). */
export async function openCase(t: TestApp): Promise<Client> {
  const ana = await t.as('ana');
  const r = await act(ana, 'case.open', { payload: {} });
  expect(r.status, r.body).toBe(200);
  expect(r.json().caseId).toBe(CASE_1);
  return ana;
}

/** Ana opens the case and publishes the lot to the given supplier organizations (default B and C). */
export async function publishLot(t: TestApp, invitees: string[] = [ORG.B, ORG.C], lot: Record<string, unknown> = {}): Promise<{ ana: Client; res: Res; result: any }> {
  const ana = await openCase(t);
  const res = await act(ana, 'rfq.publish', { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, ...lot, invitees } });
  expect(res.status, res.body).toBe(200);
  return { ana, res, result: res.json().result };
}

/** The supplier's own invitation version (contract 6.2: GET /api/cases/:id → case.version for a supplier). */
export async function invVersion(c: Client, caseId = CASE_1): Promise<number> {
  const r = await c.get(`/api/cases/${caseId}`);
  expect(r.status, r.body).toBe(200);
  return r.json().case.version;
}

/** A supplier action (quote.submit / quote.revise / quote.withdraw) with the current invitation version. */
export async function supplierAct(c: Client, action: string, payload: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<Res> {
  return act(c, action, { caseId: CASE_1, expectedVersion: await invVersion(c), payload, ...extra });
}

/** A buyer action with the current case version. */
export async function buyerAct(t: TestApp, c: Client, action: string, payload: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<Res> {
  return act(c, action, { caseId: CASE_1, expectedVersion: await caseVersion(t), payload, ...extra });
}

export async function ok(p: Promise<Res>): Promise<any> {
  const r = await p;
  expect(r.status, r.body).toBe(200);
  return r.json();
}

/**
 * The story up to "B and C quoted" (contract 6.5): publish at D0 09:00, Ben r1 at D0 14:00, Ben r2 at D1 10:00,
 * Cara r1 (three blanks) at D1 11:30. Returns the ids from the action answers.
 */
export async function playStory(t: TestApp, opts: { benR2?: boolean; benQuote?: Record<string, unknown>; benR2Quote?: Record<string, unknown>; cara?: boolean } = {}) {
  const { ana, result: pub } = await publishLot(t);
  const ben = await t.as('ben');
  const cara = await t.as('cara');
  await moveClockTo(t, 'D0 14:00');
  const b1 = (await ok(supplierAct(ben, 'quote.submit', opts.benQuote ?? B_R1))).result;
  let b2: any = null;
  await moveClockTo(t, 'D1 10:00');
  if (opts.benR2 !== false) b2 = (await ok(supplierAct(ben, 'quote.revise', opts.benR2Quote ?? B_R2))).result;
  let c1: any = null;
  await moveClockTo(t, 'D1 11:30');
  if (opts.cara !== false) c1 = (await ok(supplierAct(cara, 'quote.submit', C_R1))).result;
  const invB = pub.invitations.find((i: any) => i.supplierOrgId === ORG.B).id as string;
  const invC = pub.invitations.find((i: any) => i.supplierOrgId === ORG.C).id as string;
  return { ana, ben, cara, pub, b1, b2, c1, invB, invC };
}

export const M2_TABLES = ['rfqs', 'rfq_draft_invitees', 'invitations', 'quotes', 'quote_revisions', 'gaps', 'case_assignments', 'audit_events', 'outbox_events', 'idempotency_keys'] as const;

/** Row counts of every table an m2 action may write, plus the versions that must not move. */
export async function m2Snapshot(t: TestApp): Promise<Record<string, any>> {
  const out: Record<string, any> = {};
  for (const tb of M2_TABLES) out[tb] = (await t.sqlAdmin(`select count(*)::int as n from ${tb}`))[0].n;
  out.cases = await t.sqlAdmin('select id, status, version, open_gaps from cases order by id');
  out.invitationVersions = await t.sqlAdmin('select id, status, version from invitations order by id');
  out.quoteStatus = await t.sqlAdmin('select id, status, current_revision_no from quotes order by id');
  out.orgs = await t.sqlAdmin('select id, status from organizations order by id');
  return out;
}

export async function auditCounts(t: TestApp) {
  const [r] = await t.sqlAdmin(`select
    (select count(*)::int from audit_events where result = 'ok') as ok,
    (select count(*)::int from audit_events where result = 'denied') as denied,
    (select count(*)::int from outbox_events) as outbox`);
  return r as { ok: number; denied: number; outbox: number };
}

/** After `fn`: exactly one more ok audit event and one more outbox event, no denied event (instruction "Working means" 6). */
export async function expectOneOk(t: TestApp, fn: () => Promise<Res>, action: string, outboxType: string, actor: Persona): Promise<Res> {
  const before = await auditCounts(t);
  const r = await fn();
  expect(r.status, r.body).toBe(200);
  const after = await auditCounts(t);
  expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 1, denied: 0, outbox: 1 });
  const [a] = await t.sqlAdmin('select * from audit_events order by id desc limit 1');
  expect([a.action, a.result, a.actor_user_id]).toEqual([action, 'ok', t.personas[actor].userId]);
  const [o] = await t.sqlAdmin('select * from outbox_events order by seq desc limit 1');
  expect(o.type).toBe(outboxType);
  return r;
}

/** After `fn`: the given refusal, exactly one more denied audit event, no ok event, no outbox event. */
export async function expectOneDenied(t: TestApp, fn: () => Promise<Res>, status: number, message?: string, code?: string): Promise<Res> {
  const before = await auditCounts(t);
  const r = await fn();
  expect(r.status, r.body).toBe(status);
  const body = r.json();
  expect(Object.keys(body)).toEqual(['error']);
  expect(body.error.status).toBe(status);
  if (message) expect(body.error.message).toBe(message);
  if (code) expect(body.error.code).toBe(code);
  const after = await auditCounts(t);
  expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 0, denied: 1, outbox: 0 });
  const [a] = await t.sqlAdmin('select * from audit_events order by id desc limit 1');
  expect([a.result, a.status_code]).toEqual(['denied', status]);
  return r;
}

/** A database statement that must be refused (constraint or trigger). Returns the error message. */
export async function expectDbRefuses(t: TestApp, sql: string, params: unknown[] = []): Promise<string> {
  let err: any = null;
  try { await t.sqlAdmin(sql, params as any); } catch (e) { err = e; }
  expect(err, `the database accepted: ${sql}`).not.toBeNull();
  return String(err?.message ?? err);
}
