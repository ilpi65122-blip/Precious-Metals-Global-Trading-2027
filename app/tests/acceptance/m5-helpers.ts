// Shared helpers for the m5 acceptance tests (SYNTHETIC DEMO; synthetic personas, lot and prices only).
// Written from docs/api-contract.md section 9, docs/data-model.md "m5 tables", the design review 3.4 "Step 4", 4.1 to 4.4,
// part 5 and the m5 job file; not from the app code. Nothing here is used by the m1 to m4 tests.
import { expect } from 'vitest';
import type { TestApp, Client, Res } from '../../src/testing.js';
import { ALL_PERSONAS, type Persona } from './helpers.js';
import { CASE_1, act, ok, playStory, caseVersion, buyerAct, supplierAct, C_FULL, C_R1 } from './m2-helpers.js';
import { comparison, text } from './m3-helpers.js';
import { review, m4Snapshot } from './m4-helpers.js';

export { ALL_PERSONAS, type Persona };
export type Story = Awaited<ReturnType<typeof playStory>>;

export const JV_API = `/api/cases/${CASE_1}/jarvis`;
export const CASE_URL = `/cases/${CASE_1}`;
export const DEAD_ID = '00000000-0000-4000-8000-00000000dead';
export const BANNER = 'SYNTHETIC DEMO · SIMULATED JARVIS · rule-based · not advice';
export const JV_TABLES = ['jarvis_tasks', 'jarvis_drafts', 'jarvis_requests', 'notification_previews'] as const;

/** Contract 9.2: the sample explanation after S-1, word for word, with its citations. */
export const EXPLAIN_S1 = [
  { text: 'Same basis (per fine gram) and currency (SYN).', cites: ['B r2', 'C r1'] },
  { text: "C's goods total is 99.90 SYN lower.", cites: ['B r2', 'C r1'] },
  { text: 'C left freight, insurance and tax status blank: 3 gaps.', cites: ['C r1'] },
  { text: "B's known total 49,870.20 SYN is goods plus freight. C's total is lower only if its freight is under 219.90 SYN, with insurance and tax status on the same terms.", cites: ['B r2', 'C r1'] },
  { text: 'B revised: unit price 50.10 → 49.80; freight 150.00 → 120.00.', cites: ['B r1→r2'] },
  { text: 'C r1 validity ends D2 12:00, before the quote deadline (D2 17:00).', cites: ['C r1'] },
];
export const DRAFT_TEXT = 'Please state freight, insurance and tax status for RFQ-0001. Your revision 1 is kept unchanged.';
export const EXPLAIN_S2 = 'Both totals known. C r2 49,790.30 SYN is 79.90 lower than B r2 49,870.20 SYN. Both exclude tax.';
export const REVCMP_C = 'C r1 → r2: freight added: 140.00; insurance added: in freight; tax status added: excluded; valid until D2 12:00 → D3 17:00. Unit price unchanged.';
export const CHECK_C_R1 = 'Your r1 leaves freight, insurance and tax status blank: 3 gaps. The buyer sees each blank as a gap, never as zero.';
export const EDITED = 'SYN-EDIT please add freight, insurance and tax status to your quote';
export const previewOf = (reason: string) => `Correction requested on your quote for RFQ-0001. The buyer's reason: "${reason}"`;

/** Contract 9.2 / 9.4: the words no task line, draft or page may hold. */
export const ADVICE_WORDS = ['best', 'cheapest', 'recommend', 'winner', 'should choose'] as const;
export const ADVICE = /\b(best|cheapest|recommend\w*|winner|should choose)\b/i;
/** Page text without the fixed disclaimers that name what is absent ("not advice", 'No ranking and no "best"'). */
export const noDisclaimers = (tx: string) => tx.replace(/no ranking(,| and)? no ["“]best["”]/gi, ' ').replace(/not advice/gi, ' ');

/** The sample story (B r2, C r1 with three gaps, D1 11:30) and one pass of the worker. */
export async function jarvisStory(t: TestApp, opts: Parameters<typeof playStory>[1] = {}): Promise<Story> {
  const s = await playStory(t, opts);
  await t.jarvis.tick();
  return s;
}

/** `jarvis.explain.request` with the current case version (contract 9.1). */
export const explain = (t: TestApp, c: Client, snapshotId: unknown, extra: Record<string, unknown> = {}) =>
  buyerAct(t, c, 'jarvis.explain.request', snapshotId === undefined ? {} : { snapshotId }, extra);

/** Ana marks the comparison as reviewed and asks JARVIS; the worker is not run. Returns the snapshot id. */
export async function reviewAndAsk(t: TestApp, ana: Client): Promise<string> {
  const snapshotId = await review(t, ana);
  await ok(explain(t, ana, snapshotId));
  return snapshotId;
}

export async function panel(c: Client): Promise<any> {
  const r = await c.get(JV_API);
  expect(r.status, r.body).toBe(200);
  return r.json().jarvis;
}
export const tasksOf = (p: any, kind: string) => (p.tasks as any[]).filter((x) => x.kind === kind);
export const linesOf = (task: any) => (task.lines as any[]).map((l) => ({ text: l.text, cites: l.cites }));

/** The story, reviewed (S-1), asked and answered: the explanation with one pending draft to Cara. */
export async function askedStory(t: TestApp, opts: Parameters<typeof playStory>[1] = {}) {
  const s = await jarvisStory(t, opts);
  const snapshotId = await reviewAndAsk(t, s.ana);
  await t.jarvis.tick();
  const explanation = tasksOf(await panel(s.ana), 'comparison_explanation')[0];
  const draft = explanation?.drafts?.[0];
  return { ...s, snapshotId, explanation, draft, draftId: draft?.id as string };
}
export type Asked = Awaited<ReturnType<typeof askedStory>>;

/** `jarvis.draft.approve` / `.reject` with the current case version. */
export const decide = (t: TestApp, c: Client, what: 'approve' | 'reject', draftId: unknown, body?: unknown, extra: Record<string, unknown> = {}) =>
  act(c, `jarvis.draft.${what}`, { caseId: CASE_1, expectedVersion: undefined, ...extra, payload: { ...(draftId === undefined ? {} : { draftId }), ...(body === undefined ? {} : { body }) } });
export async function decideNow(t: TestApp, c: Client, what: 'approve' | 'reject', draftId: unknown, body?: unknown, extra: Record<string, unknown> = {}): Promise<Res> {
  return decide(t, c, what, draftId, body, { expectedVersion: await caseVersion(t), ...extra });
}

/** Cara answers with r2 (freight 140.00, in freight, excluded, valid D3 17:00), contract 9.2. */
export const caraR2 = (cara: Client) => ok(supplierAct(cara, 'quote.revise', C_FULL));
export { C_R1, C_FULL };

export const jvAct = (c: Client, action: 'jarvis.pause' | 'jarvis.resume', extra: Record<string, unknown> = {}) => act(c, action, { payload: {}, ...extra });
export async function pause(t: TestApp): Promise<Client> { const priya = await t.as('priya'); await ok(jvAct(priya, 'jarvis.pause')); return priya; }

/** The worker's view (contract 9.4). */
export async function events(t: TestApp): Promise<{ paused: boolean; events: any[] }> {
  const r = await t.jarvis.call('GET', '/jarvis-api/events');
  expect(r.status, r.body).toBe(200);
  return r.json();
}
export const postTask = (t: TestApp, body: unknown, token?: string | null) => token === undefined ? t.jarvis.call('POST', '/jarvis-api/tasks', body) : t.jarvis.call('POST', '/jarvis-api/tasks', body, token);
export const ackEvent = (t: TestApp, seq: number | string) => t.jarvis.call('POST', `/jarvis-api/events/${seq}/ack`);
export async function refused(t: TestApp): Promise<number> { return (await t.sqlAdmin('select refused from jarvis_state where id = 1'))[0].refused; }
export async function count(t: TestApp, table: string, where = 'true', params: unknown[] = []): Promise<number> {
  return (await t.sqlAdmin(`select count(*)::int as n from ${table} where ${where}`, params))[0].n;
}

/** Everything an m2 to m5 action may write (not the worker's "last seen" time, which is real time). */
export async function m5Snapshot(t: TestApp): Promise<Record<string, any>> {
  return {
    ...(await m4Snapshot(t)),
    jarvis_requests: await t.sqlAdmin('select snapshot_id, requested_by from jarvis_requests order by requested_at, snapshot_id'),
    jarvis_tasks: await t.sqlAdmin('select id, kind, source_key, audience_user_id, lines from jarvis_tasks order by id'),
    jarvis_drafts: await t.sqlAdmin('select id, status, body, final_body, correction_id, decided_by from jarvis_drafts order by id'),
    notification_previews: await t.sqlAdmin('select id, user_id, body from notification_previews order by id'),
    jarvis_state: await t.sqlAdmin('select paused, refused from jarvis_state'),
    acks: await count(t, 'jarvis_event_acks'),
  };
}
export async function expectNoWrite(t: TestApp, fn: () => Promise<unknown>): Promise<void> {
  const before = await m5Snapshot(t);
  await fn();
  const after = await m5Snapshot(t);
  expect({ ...after, audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
}

/** The whole of audit_events and outbox_events as one text. */
export async function auditAndOutbox(t: TestApp): Promise<string> {
  return JSON.stringify(await t.sqlAdmin('select * from audit_events')) + JSON.stringify(await t.sqlAdmin('select * from outbox_events'));
}

/** The citations a snapshot allows: "B r2" per column, plus "B r1→r2" for a revised one (contract 9.2). */
export async function allowedCites(ana: Client): Promise<string[]> {
  const out: string[] = [];
  for (const c of (await comparison(ana)).columns as any[]) {
    if (c.blocked && !/Returned for correction/.test(c.selectable)) continue;
    const n = c.revision.revisionNo as number;
    out.push(`${c.letter} r${n}`);
    if (n > 1) out.push(`${c.letter} r${n - 1}→r${n}`);
  }
  return out;
}

/** The JARVIS panel of a page as text ('' when the page has none). */
export function panelText(html: string): string {
  const at = html.indexOf('data-testid="jv-banner"');
  if (at < 0) return '';
  const end = html.indexOf('</section>', at);
  return text(html.slice(at - 60, end < 0 ? undefined : end));
}
export const testIds = (html: string, id: string) => html.split(`data-testid="${id}"`).length - 1;
export const jvForms = (html: string) => html.split('/jarvis/').length - 1 + (html.split('action="/tower/jarvis"').length - 1);
