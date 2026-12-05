// Shared helpers for the m1 acceptance tests (SYNTHETIC DEMO; synthetic personas only).
// Written from docs/api-contract.md and docs/data-model.md, not from the app code.
import { expect } from 'vitest';
import type { TestApp, Res } from '../../src/testing.js';

export const ALL_PERSONAS = ['ana', 'ben', 'bo', 'bea', 'cara', 'dev', 'priya', 'rui', 'rhea'] as const;
export type Persona = (typeof ALL_PERSONAS)[number];

export const CASE_1 = 'PMGT-2027-001';

/** Contract 2.2: every JSON error is exactly { error: { status, code, message } } and nothing else. */
export function expectError(r: Res, status: number, code?: string) {
  expect(r.status).toBe(status);
  const body = r.json();
  expect(Object.keys(body)).toEqual(['error']);
  expect(Object.keys(body.error).sort()).toEqual(['code', 'message', 'status']);
  expect(body.error.status).toBe(status);
  if (code) expect(body.error.code).toBe(code);
  if (status === 404) expect(body.error).toEqual({ status: 404, code: 'not_found', message: 'Not found' });
}

export interface Counts { audit: number; auditOk: number; auditDenied: number; outbox: number; cases: number; assignments: number; idem: number }

export async function counts(t: TestApp): Promise<Counts> {
  const [r] = await t.sqlAdmin(`select
    (select count(*)::int from audit_events) as audit,
    (select count(*)::int from audit_events where result = 'ok') as "auditOk",
    (select count(*)::int from audit_events where result = 'denied') as "auditDenied",
    (select count(*)::int from outbox_events) as outbox,
    (select count(*)::int from cases) as cases,
    (select count(*)::int from case_assignments) as assignments,
    (select count(*)::int from idempotency_keys) as idem`);
  return r as Counts;
}

export async function lastAudit(t: TestApp) {
  const [r] = await t.sqlAdmin('select * from audit_events order by id desc limit 1');
  return r;
}

export async function lastOutbox(t: TestApp) {
  const [r] = await t.sqlAdmin('select * from outbox_events order by seq desc limit 1');
  return r;
}

export async function membershipVersion(t: TestApp, membershipId: string): Promise<number> {
  const [r] = await t.sqlAdmin('select version, status from memberships where id = $1', [membershipId]);
  return r.version;
}

export async function clockRow(t: TestApp) {
  const [r] = await t.sqlAdmin('select current_at, version from demo_clock where id = 1');
  return r as { current_at: Date | string; version: number };
}

export async function caseRow(t: TestApp, id: string) {
  const [r] = await t.sqlAdmin('select * from cases where id = $1', [id]);
  return r;
}

/** Ana opens a case through the API (contract 2.1 case.open); returns the new case id. */
export async function anaOpensCase(t: TestApp): Promise<string> {
  const ana = await t.as('ana');
  const r = await ana.post('/api/actions', { action: 'case.open' });
  expect(r.status).toBe(200);
  return r.json().caseId;
}

export function iso(v: Date | string): string {
  return new Date(v).toISOString();
}
