// Shared helpers for the m4 acceptance tests (SYNTHETIC DEMO; synthetic personas, lot and prices only).
// Written from docs/api-contract.md section 8, docs/data-model.md "m4 tables", the design review 3.3, 3.4, 4.1 to 4.4,
// part 5.1 and the m4 job file; not from the app code. Nothing here is used by the m1 to m3 tests.
import { expect } from 'vitest';
import type { TestApp, Client, Res } from '../../src/testing.js';
import { ALL_PERSONAS, type Persona } from './helpers.js';
import { CASE_1, act, ok, playStory, caseVersion } from './m2-helpers.js';
import { comparison, col, snap, m3Snapshot } from './m3-helpers.js';

export { ALL_PERSONAS, type Persona };
export type Story = Awaited<ReturnType<typeof playStory>>;

export const ROOM_TABLES = ['rooms', 'room_participants', 'room_agenda_items', 'room_messages', 'room_notes'] as const;
export const ROOM_URL = `/cases/${CASE_1}/room`;
export const ROOM_API = `/api/cases/${CASE_1}/room`;
export const DEAD_ID = '00000000-0000-4000-8000-00000000dead';

/** Contract 8.3: the carried gaps, in this order. */
export const GAP_AGENDA = (rev = 'r1') => [
  `Freight not stated in ${rev} (acknowledged gap)`,
  `Insurance not stated in ${rev} (acknowledged gap)`,
  `Tax status not stated in ${rev} (acknowledged gap)`,
];

// Synthetic texts with markers that can be searched for in audit and outbox rows.
export const MSG_ANA = 'SYN-MSG-ANA can you state the freight for this lot';
export const MSG_CARA = 'SYN-MSG-CARA freight will follow in the room';
export const NOTE_ANA = 'SYN-NOTE-ANA private to Ardent Vale';
export const NOTE_CARA = 'SYN-NOTE-CARA private to Velmora';
export const AGENDA_ANA = 'SYN-AGENDA-ANA delivery window';
export const CLOSE_REASON = 'SYN-CLOSE discussion finished';
export const REVOKE_REASON = 'SYN-REVOKE left the team';

/** The open gap ids of a comparison column, in the order freight, insurance, tax (contract 8.3 `gaps`). */
export async function gapIds(ana: Client, letter: string): Promise<string[]> {
  const c = col(await comparison(ana), letter);
  const order = ['freight', 'insurance', 'tax'];
  return [...(c.gaps as any[])].sort((a, b) => order.indexOf(a.field) - order.indexOf(b.field)).map((g) => g.id);
}

/** Ana marks the comparison as reviewed; returns the snapshot id (contract 7.1). */
export async function review(t: TestApp, ana: Client): Promise<string> {
  return (await ok(snap(t, ana))).result.snapshotId as string;
}

/** `room.open` with the current case version (contract 8.1). */
export async function sendOpen(t: TestApp, c: Client, payload: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<Res> {
  return act(c, 'room.open', { caseId: CASE_1, expectedVersion: await caseVersion(t), payload, ...extra });
}

/** Ana reviews and opens the discussion with supplier C (all gaps acknowledged) or B. Returns the action result. */
export async function openRoom(t: TestApp, s: Story, letter: 'B' | 'C' = 'C'): Promise<any> {
  const snapshotId = await review(t, s.ana);
  const revisionId = col(await comparison(s.ana), letter).revision.id as string;
  const acknowledgedGaps = await gapIds(s.ana, letter);
  const r = await sendOpen(t, s.ana, { revisionId, snapshotId, acknowledgedGaps });
  expect(r.status, r.body).toBe(200);
  return { ...r.json().result, caseVersion: r.json().caseVersion, snapshotId, revisionId, acknowledgedGaps };
}

/** The sample story (B r2, C r1 with three gaps, D1 11:30) with the room opened with C: Ana and Cara are the participants. */
export async function roomStory(t: TestApp, letter: 'B' | 'C' = 'C') {
  const s = await playStory(t);
  const room = await openRoom(t, s, letter);
  return { ...s, room };
}

/** A room action: no `expectedVersion` (contract 8.1). */
export function roomAct(c: Client, action: string, payload: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): Promise<Res> {
  return act(c, action, { caseId: CASE_1, payload, ...extra });
}

export async function readRoom(c: Client): Promise<any> {
  const r = await c.get(ROOM_API);
  expect(r.status, r.body).toBe(200);
  return r.json();
}

/** Everything an m2, m3 or m4 action may write. */
export async function m4Snapshot(t: TestApp): Promise<Record<string, any>> {
  return {
    ...(await m3Snapshot(t)),
    rfqStatus: await t.sqlAdmin('select id, status from rfqs order by id'),
    rooms: await t.sqlAdmin('select id, status, selected_revision_id, close_reason from rooms order by id'),
    room_participants: await t.sqlAdmin('select room_id, user_id, status from room_participants order by user_id'),
    room_agenda_items: await t.sqlAdmin('select id, seq, body, status from room_agenda_items order by seq'),
    room_messages: await t.sqlAdmin('select id, seq, body from room_messages order by seq'),
    room_notes: await t.sqlAdmin('select id, org_id, body from room_notes order by id'),
  };
}

/** `fn` must leave every business row as it was (a denied audit event is allowed). */
export async function expectNoWrite(t: TestApp, fn: () => Promise<unknown>): Promise<void> {
  const before = await m4Snapshot(t);
  await fn();
  const after = await m4Snapshot(t);
  expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
}

/** A form post with repeated fields (the `ack` tick boxes of contract 8.4). */
export async function postPairs(t: TestApp, c: Client, url: string, pairs: Array<[string, string]>): Promise<Res> {
  const r = await t.app.inject({
    method: 'POST', url,
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(c.cookie ? { cookie: c.cookie } : {}) },
    payload: new URLSearchParams(pairs).toString(),
  });
  return { status: r.statusCode, body: r.body, headers: r.headers as any, json: () => JSON.parse(r.body) };
}

/** The whole of audit_events and outbox_events as one text, for "this text never appears" checks. */
export async function auditAndOutboxText(t: TestApp): Promise<string> {
  const a = await t.sqlAdmin('select * from audit_events');
  const o = await t.sqlAdmin('select * from outbox_events');
  return JSON.stringify(a) + JSON.stringify(o);
}

/** Number of forms on a page that post to the given path. */
export const formCount = (html: string, path: string) => html.split(`action="${path}"`).length - 1;
