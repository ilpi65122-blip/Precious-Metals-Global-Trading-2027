// Shared helpers for the m3 acceptance tests (SYNTHETIC DEMO; synthetic personas, lot and prices only).
// Written from docs/api-contract.md section 7, docs/data-model.md "m3 tables", the design review 3.3, 3.4, 4.2, 4.3
// and the m3 job file; not from the app code. Nothing here is used by the m1 or m2 tests.
import { expect } from 'vitest';
import type { TestApp, Client, Res } from '../../src/testing.js';
import { CASE_1, ORG, B_R1, C_R1, act, ok, publishLot, supplierAct, buyerAct, m2Snapshot } from './m2-helpers.js';

export const REASON = 'Please state freight, insurance and tax status.'; // job file, Task 4 (synthetic)
export const B_R3 = { ...B_R1, unitPrice: '49.75', freight: '120.00' }; // job file, Task 3

/** Words that must never appear in a comparison (BLUEPRINT ch. 6; design review 3.4 "No ranking"; T7). */
export const RANK_WORDS = /\b(best|cheapest|lowest|recommended|recommend|recommends|winner|ranked)\b/i;

/** Page text with the allowed disclaimer 'No ranking and no "best"' (job file Task 1) taken out, for the rank-word checks. */
export const noDisclaimer = (tx: string) => tx.replace(/no ranking(,| and)? no ["“]best["”]/gi, ' ').replace(/no ranking/gi, ' ');

export const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&middot;/g, '·').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/\s+/g, ' ');
export const ribbonOf = (html: string) => { const at = html.indexOf('data-testid="ribbon"'); return at < 0 ? '' : text(html.slice(at - 200 < 0 ? 0 : at - 200, at + 1500)); };

export async function comparison(ana: Client): Promise<any> {
  const r = await ana.get(`/api/cases/${CASE_1}/comparison`);
  expect(r.status, r.body).toBe(200);
  return r.json();
}
export const col = (cmp: any, letter: string) => cmp.columns.find((c: any) => c.letter === letter);

/** Ana saves a comparison snapshot with the current case version (contract 7.1). */
export const snap = (t: TestApp, ana: Client, extra: Record<string, unknown> = {}) => buyerAct(t, ana, 'comparison.snapshot', {}, extra);
/** Ana requests a correction on a revision with the current case version (contract 7.1). `reason: null` leaves the reason out. */
export const correct = (t: TestApp, ana: Client, revisionId: string, reason: string | null = REASON, extra: Record<string, unknown> = {}) =>
  buyerAct(t, ana, 'correction.request', reason === null ? { revisionId } : { revisionId, reason }, extra);

/**
 * A story whose quotes stay valid past decide-by (valid until D5), all at D0 09:00:
 * Ben r1 (complete), Cara r1 (three blanks). For the window tests (T10) and wherever expiry must not interfere.
 */
export async function longStory(t: TestApp, opts: { ben?: boolean } = {}) {
  const { ana, result: pub } = await publishLot(t);
  const ben = await t.as('ben');
  const cara = await t.as('cara');
  let b1: any = null;
  if (opts.ben !== false) b1 = (await ok(supplierAct(ben, 'quote.submit', { ...B_R1, validUntil: 'D5' }))).result;
  const c1 = (await ok(supplierAct(cara, 'quote.submit', { ...C_R1, validUntil: 'D5' }))).result;
  const invB = pub.invitations.find((i: any) => i.supplierOrgId === ORG.B).id as string;
  const invC = pub.invitations.find((i: any) => i.supplierOrgId === ORG.C).id as string;
  return { ana, ben, cara, b1, c1, invB, invC };
}

/** Everything an m2 or m3 action may write: row counts, versions, states, and the two m3 tables. */
export async function m3Snapshot(t: TestApp): Promise<Record<string, any>> {
  return {
    ...(await m2Snapshot(t)),
    comparison_snapshots: await t.sqlAdmin('select id, seq, hash from comparison_snapshots order by seq'),
    correction_requests: await t.sqlAdmin('select id, revision_id, reason from correction_requests order by id'),
    gapRows: await t.sqlAdmin('select id, status from gaps order by id'),
  };
}

/** `fn` must leave every business row as it was (a denied audit event is allowed). */
export async function expectNothingWritten(t: TestApp, fn: () => Promise<unknown>): Promise<void> {
  const before = await m3Snapshot(t);
  await fn();
  const after = await m3Snapshot(t);
  expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
}

export async function count(t: TestApp, table: string, where = 'true', params: unknown[] = []): Promise<number> {
  return (await t.sqlAdmin(`select count(*)::int as n from ${table} where ${where}`, params))[0].n;
}

/** Every key and every string value in a JSON answer, for "no ranking field, no price" checks. */
export function walk(v: unknown, keys: string[] = [], strings: string[] = [], numbers: number[] = []) {
  if (Array.isArray(v)) v.forEach((x) => walk(x, keys, strings, numbers));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { keys.push(k); walk(x, keys, strings, numbers); }
  else if (typeof v === 'string') strings.push(v);
  else if (typeof v === 'number') numbers.push(v);
  return { keys, strings, numbers };
}

export async function buyerCase(ana: Client): Promise<any> {
  const r = await ana.get(`/api/cases/${CASE_1}`);
  expect(r.status, r.body).toBe(200);
  return r.json();
}

export function expectMessage(r: Res, status: number, message: string, code = 'invalid_state') {
  expect([r.status, r.json().error?.message, r.json().error?.code], r.body).toEqual([status, message, code]);
}
