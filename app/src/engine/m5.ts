// m5 JARVIS (simulated). Two halves, both server-side:
//  1. engine actions (called only from workflow.apply): ask for an explanation, approve or reject a draft, pause / resume;
//  2. the service side behind /jarvis-api: what the separate worker program may read (a context built per event,
//     never notes, room messages or anything the task's reader may not see) and what it may propose.
// The worker has no database access. Every figure in a context is computed here, by the database (numeric).
// Design review 3.4 step 4, 4.2, 4.3 "JARVIS isolation", 4.4.
import { createHash } from 'node:crypto';
import type { Db, Tx } from '../db/db.js';
import type { Actor } from './actor.js';
import { EngineError } from './errors.js';
import { bad, clock, conflict, recompute, UUID, type Change } from './m2.js';
import { liveSet, requestCorrection } from './m3.js';
import { clockLabel } from '../reads.js';

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

// ---------------------------------------------------------------- engine actions

export async function explainRequest(tx: Tx, c: any, actor: Actor, payload: Record<string, unknown>): Promise<Change> {
  const id = payload.snapshotId;
  if (typeof id !== 'string' || !UUID.test(id)) throw bad('snapshotId is required: mark the comparison as reviewed first');
  const snap = (await tx.query('SELECT id, seq, hash FROM comparison_snapshots WHERE id = $1 AND case_id = $2', [id, c.id]))[0];
  if (!snap) throw new EngineError('not_found');
  const live = await liveSet(tx, c.id);
  if (snap.hash !== live.hash) throw conflict('A quote changed since you reviewed it');
  if ((await tx.query('SELECT 1 FROM jarvis_requests WHERE snapshot_id = $1', [snap.id]))[0]) throw conflict(`JARVIS was already asked about S-${snap.seq}`);
  await tx.query('INSERT INTO jarvis_requests (snapshot_id, case_id, requested_by, requested_org_id, requested_at) VALUES ($1, $2, $3, $4, now_demo())',
    [snap.id, c.id, actor.userId, actor.orgId]);
  const r = await recompute(tx, c);
  return {
    caseId: c.id, caseVersion: r.version, targetType: 'comparison_snapshot', targetId: snap.id, targetVersion: r.version,
    before: null, after: { asked: `S-${snap.seq}` }, reason: null, outboxPayload: { snapshot: `S-${snap.seq}` },
    result: { caseId: c.id, status: r.status, snapshotId: snap.id, label: `S-${snap.seq}` },
  };
}

export async function draftDecide(tx: Tx, action: string, c: any, actor: Actor, payload: Record<string, unknown>): Promise<Change> {
  const id = payload.draftId;
  if (typeof id !== 'string' || !UUID.test(id)) throw bad('draftId is required');
  // Only the named reviewer ever finds the draft (anyone else: 404).
  const d = (await tx.query('SELECT * FROM jarvis_drafts WHERE id = $1 AND case_id = $2 AND reviewer_user_id = $3 AND reviewer_org_id = $4 FOR UPDATE',
    [id, c.id, actor.userId, actor.orgId]))[0];
  if (!d) throw new EngineError('not_found');
  if (d.status !== 'pending') throw conflict(`This draft is already ${d.status}`);
  const base = { targetType: 'jarvis_draft', targetId: d.id as string, before: { status: 'pending' }, reason: null, outboxPayload: {} as Record<string, unknown>, buyerOnly: true };

  if (action === 'jarvis.draft.reject') {
    await tx.query(`UPDATE jarvis_drafts SET status = 'rejected', decided_at = now_demo(), decided_by = $2 WHERE id = $1`, [d.id, actor.userId]);
    const r = await recompute(tx, c);
    return { ...base, caseId: c.id, caseVersion: r.version, targetVersion: r.version, after: { status: 'rejected' },
      result: { caseId: c.id, status: r.status, draftId: d.id, draftStatus: 'rejected' } };
  }

  let body = d.body as string;
  if (payload.body !== undefined && payload.body !== null) {
    if (typeof payload.body !== 'string' || payload.body.trim().length < 1 || payload.body.trim().length > 500) throw bad('The text must be 1 to 500 characters');
    body = payload.body.trim();
  }
  // The person the draft is addressed to lost access since it was written → blocked, nothing is requested.
  const who = (await tx.query(
    `SELECT i.status AS inv, o.status AS org, m.status AS mem, a.status AS asg
       FROM quote_revisions r JOIN quotes q ON q.id = r.quote_id JOIN invitations i ON i.id = q.invitation_id
       JOIN organizations o ON o.id = $2
       LEFT JOIN memberships m ON m.user_id = $3 AND m.org_id = $2
       LEFT JOIN case_assignments a ON a.case_id = r.case_id AND a.user_id = $3 AND a.org_id = $2
      WHERE r.id = $1`, [d.revision_id, d.audience_org_id, d.audience_user_id]))[0];
  if (!who || who.inv === 'revoked' || who.org !== 'approved' || who.mem !== 'active' || who.asg !== 'active') {
    await tx.query(`UPDATE jarvis_drafts SET status = 'blocked', decided_at = now_demo(), decided_by = $2 WHERE id = $1`, [d.id, actor.userId]);
    const r = await recompute(tx, c);
    return { ...base, outbox: 'jarvis.draft.blocked', caseId: c.id, caseVersion: r.version, targetVersion: r.version, after: { status: 'blocked' },
      result: { caseId: c.id, status: r.status, draftId: d.id, draftStatus: 'blocked' } };
  }
  // The same checks and the same writes as a correction requested by hand (m3), in this transaction.
  const ch = await requestCorrection(tx, c, actor, { revisionId: d.revision_id, reason: body });
  await tx.query(`UPDATE jarvis_drafts SET status = 'approved', final_body = $2, correction_id = $3, decided_at = now_demo(), decided_by = $4 WHERE id = $1`,
    [d.id, body, ch.targetId, actor.userId]);
  return {
    ...base, caseId: c.id, caseVersion: ch.caseVersion, targetVersion: ch.targetVersion, after: { status: 'approved', edited: body !== d.body },
    result: { ...ch.result, draftId: d.id, draftStatus: 'approved' },
    extras: [{ action: 'correction.request', caseId: c.id, caseVersion: ch.caseVersion, targetType: ch.targetType, targetId: ch.targetId, before: ch.before, after: ch.after,
      outbox: 'correction.requested', supplierOrgId: ch.supplierOrgId ?? null, outboxPayload: ch.outboxPayload, by: 'engine', reasonCode: 'engine.jarvis_draft' }],
  };
}

export async function jarvisSwitch(tx: Tx, action: string, state: any, actor: Actor): Promise<Change> {
  const paused = action === 'jarvis.pause';
  await tx.query('UPDATE jarvis_state SET paused = $1, paused_by = $2, changed_at = now_demo() WHERE id = 1', [paused, actor.userId]);
  return { caseId: null, caseVersion: null, targetType: 'jarvis', targetId: '1', targetVersion: null, before: { paused: state.paused }, after: { paused },
    reason: null, outboxPayload: {}, result: { paused } };
}

// ---------------------------------------------------------------- service side (the worker's only door)

export class ServiceError extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } }

/** True when the presented token's hash is the stored one. After a demo reset the row is written again from `configuredHash`. */
export async function serviceAuth(db: Db, token: string | undefined, configuredHash: string | null): Promise<boolean> {
  if (!token || token.length < 16 || token.length > 200) return false;
  return db.tx(async (tx) => {
    let row = (await tx.query(`SELECT token_hash FROM service_tokens WHERE name = 'jarvis'`))[0];
    if (!row && configuredHash) {
      await tx.query(`INSERT INTO service_tokens (name, token_hash, created_at) VALUES ('jarvis', $1, now()) ON CONFLICT (name) DO NOTHING`, [configuredHash]);
      row = { token_hash: configuredHash };
    }
    return !!row && row.token_hash === sha256(token);
  });
}

export async function registerToken(db: Db, hash: string): Promise<void> {
  await db.tx((tx) => tx.query(
    `INSERT INTO service_tokens (name, token_hash, created_at) VALUES ('jarvis', $1, now()) ON CONFLICT (name) DO UPDATE SET token_hash = EXCLUDED.token_hash, created_at = now()`, [hash]));
}

const FIELDS: Array<[string, string]> = [['unit_price', 'unit price'], ['freight', 'freight'], ['insurance', 'insurance'], ['tax_status', 'tax status'], ['valid', 'valid until']];
const trim2 = (s: string | null) => (s === null ? null : s.includes('.') ? s.replace(/(\.\d{2}\d*?)0+$/, '$1') : s);

interface RevFacts {
  id: string; quoteId: string; cite: string; letter: string; revisionNo: number; unitPrice: string; goodsTotal: string; freight: string | null; insurance: string | null;
  taxStatus: string | null; knownTotal: string | null; validUntil: string; validBeforeDeadline: boolean; gaps: string[]; submittedBy: string; supplierOrgId: string;
  previous: { cite: string; changes: Array<{ field: string; from: string | null; to: string | null }>; priceChanged: boolean } | null;
}

async function revFacts(tx: Tx, ids: string[], epoch: Date, deadline: Date): Promise<RevFacts[]> {
  const rows = await tx.query(
    `SELECT r.id, r.quote_id, r.revision_no, r.supplier_org_id, r.submitted_by, o.letter, r.unit_price::text AS unit_price, r.goods_total::text AS goods_total,
            r.freight::text AS freight, r.insurance, r.tax_status, r.valid_until,
            CASE WHEN r.freight IS NOT NULL AND r.insurance IS NOT NULL AND r.tax_status IS NOT NULL THEN (r.goods_total + r.freight)::text END AS total,
            p.unit_price::text AS p_unit_price, p.freight::text AS p_freight, p.insurance AS p_insurance, p.tax_status AS p_tax_status, p.valid_until AS p_valid_until, p.id AS p_id
       FROM quote_revisions r JOIN organizations o ON o.id = r.supplier_org_id
       LEFT JOIN quote_revisions p ON p.quote_id = r.quote_id AND p.revision_no = r.revision_no - 1
      WHERE r.id = ANY($1::uuid[]) ORDER BY o.letter`, [ids]);
  return rows.map((r: any) => {
    const lab = (v: unknown) => clockLabel(epoch, new Date(v as string)).label;
    const cur: Record<string, string | null> = { unit_price: trim2(r.unit_price), freight: r.freight, insurance: r.insurance, tax_status: r.tax_status, valid: lab(r.valid_until) };
    const prev: Record<string, string | null> | null = r.p_id ? { unit_price: trim2(r.p_unit_price), freight: r.p_freight, insurance: r.p_insurance, tax_status: r.p_tax_status, valid: lab(r.p_valid_until) } : null;
    return {
      id: r.id, quoteId: r.quote_id, cite: `${r.letter} r${r.revision_no}`, letter: r.letter, revisionNo: r.revision_no, unitPrice: trim2(r.unit_price)!, goodsTotal: r.goods_total,
      freight: r.freight, insurance: r.insurance, taxStatus: r.tax_status, knownTotal: r.total, validUntil: lab(r.valid_until), validBeforeDeadline: new Date(r.valid_until) < deadline,
      gaps: [r.freight === null ? 'freight' : null, r.insurance === null ? 'insurance' : null, r.tax_status === null ? 'tax status' : null].filter((x): x is string => !!x),
      submittedBy: r.submitted_by, supplierOrgId: r.supplier_org_id,
      previous: prev ? { cite: `${r.letter} r${r.revision_no - 1}→r${r.revision_no}`, priceChanged: prev.unit_price !== cur.unit_price,
        changes: FIELDS.filter(([k]) => prev[k] !== cur[k]).map(([k, name]) => ({ field: name, from: prev[k], to: cur[k] })) } : null,
    };
  });
}

/** x − y as an exact decimal string and its sign; the database does the arithmetic. */
async function minus(tx: Tx, x: string, y: string): Promise<{ abs: string; sign: number }> {
  const r = (await tx.query('SELECT abs($1::numeric - $2::numeric)::text AS abs, sign($1::numeric - $2::numeric)::int AS sign', [x, y]))[0];
  return { abs: r.abs, sign: r.sign };
}

export interface EventContext {
  kind: 'explain' | 'quote' | 'deadline' | 'none';
  /** Every citation a task about this event may carry. */
  cites: string[];
  facts: Record<string, unknown>;
}

interface Built { ctx: EventContext; caseId: string | null; internal: Record<string, any> }

/** What JARVIS may know about one event. Nothing from notes, room messages, files or other cases ever enters here. */
async function build(tx: Tx, ev: any): Promise<Built> {
  const none: Built = { ctx: { kind: 'none', cites: [], facts: {} }, caseId: ev.case_id ?? null, internal: {} };
  if (!ev.case_id) return none;
  const rfq = (await tx.query('SELECT id, number, status, currency, price_basis, quote_deadline, decide_by FROM rfqs WHERE case_id = $1', [ev.case_id]))[0];
  const kase = (await tx.query('SELECT created_by, buyer_org_id FROM cases WHERE id = $1', [ev.case_id]))[0];
  if (!rfq || !kase) return none;
  const { epoch } = await clock(tx);
  const lab = (v: unknown) => clockLabel(epoch, new Date(v as string)).label;
  const buyer = { userId: kase.created_by as string, orgId: kase.buyer_org_id as string };

  if (ev.type === 'jarvis.explain.requested') {
    const snap = (await tx.query(
      `SELECT s.id, s.seq, s.revision_ids, q.requested_by, q.requested_org_id FROM comparison_snapshots s JOIN jarvis_requests q ON q.snapshot_id = s.id
        WHERE s.id::text = $1 AND s.case_id = $2`, [ev.target_id, ev.case_id]))[0];
    if (!snap) return none;
    const quotes = await revFacts(tx, snap.revision_ids, epoch, new Date(rfq.quote_deadline));
    const status = await tx.query('SELECT id, status, current_revision_no FROM quotes WHERE id = ANY($1::uuid[])', [quotes.map((q) => q.quoteId)]);
    const draftable = quotes.filter((q) => q.gaps.length > 0 && status.some((s: any) => s.id === q.quoteId && s.status === 'under_review' && s.current_revision_no === q.revisionNo));
    let pair: Record<string, unknown> | null = null;
    if (quotes.length === 2) {
      const [a, b] = quotes;
      const g = await minus(tx, a.goodsTotal, b.goodsTotal);
      pair = { goodsLower: g.sign === 0 ? null : g.sign < 0 ? a.letter : b.letter, goodsDiff: g.abs };
      if (a.knownTotal && b.knownTotal) {
        const t = await minus(tx, a.knownTotal, b.knownTotal);
        pair.totals = { lower: t.sign === 0 ? null : t.sign < 0 ? a.letter : b.letter, diff: t.abs, sameTax: a.taxStatus === b.taxStatus };
      } else if (!!a.knownTotal !== !!b.knownTotal) {
        const known = a.knownTotal ? a : b; const other = a.knownTotal ? b : a;
        if (other.freight === null) {
          const t = await minus(tx, known.knownTotal!, other.goodsTotal);
          pair.threshold = { known: known.letter, other: other.letter, room: t.sign > 0 ? t.abs : null };
        }
      }
    }
    const pub = (q: RevFacts) => ({ cite: q.cite, letter: q.letter, revisionNo: q.revisionNo, unitPrice: q.unitPrice, goodsTotal: q.goodsTotal, freight: q.freight,
      insurance: q.insurance, taxStatus: q.taxStatus, knownTotal: q.knownTotal, validUntil: q.validUntil, validBeforeDeadline: q.validBeforeDeadline, gaps: q.gaps, previous: q.previous });
    return {
      caseId: ev.case_id,
      ctx: { kind: 'explain', cites: [...quotes.map((q) => q.cite), ...quotes.filter((q) => q.previous).map((q) => q.previous!.cite)],
        facts: { snapshot: `S-${snap.seq}`, rfq: rfq.number, currency: rfq.currency, priceBasis: rfq.price_basis, quoteDeadline: lab(rfq.quote_deadline),
          quotes: quotes.map(pub), pair, draftable: draftable.map((q) => q.cite) } },
      internal: { snapshotId: snap.id, sourceKey: `snapshot:${snap.id}`, audience: { userId: snap.requested_by, orgId: snap.requested_org_id },
        draftable: Object.fromEntries(draftable.map((q) => [q.cite, { revisionId: q.id, userId: q.submittedBy, orgId: q.supplierOrgId }])) },
    };
  }

  if (ev.type === 'quote.submitted' || ev.type === 'quote.revised') {
    // The event's target is the revision that was submitted.
    const rev = (await tx.query('SELECT id FROM quote_revisions WHERE id::text = $1 AND case_id = $2', [ev.target_id, ev.case_id]))[0];
    if (!rev) return none;
    const [q] = await revFacts(tx, [rev.id], epoch, new Date(rfq.quote_deadline));
    return {
      caseId: ev.case_id,
      ctx: { kind: 'quote', cites: [q.cite, ...(q.previous ? [q.previous.cite] : [])],
        facts: { rfq: rfq.number, cite: q.cite, letter: q.letter, revisionNo: q.revisionNo, gaps: q.gaps, validUntil: q.validUntil, validBeforeDeadline: q.validBeforeDeadline,
          quoteDeadline: lab(rfq.quote_deadline), previous: q.previous } },
      internal: { revisionId: q.id, sourceKey: `revision:${q.id}`, supplier: { userId: q.submittedBy, orgId: q.supplierOrgId }, buyer, revised: !!q.previous },
    };
  }

  if (ev.type === 'rfq.published') {
    return { caseId: ev.case_id, ctx: { kind: 'deadline', cites: [rfq.number], facts: { rfq: rfq.number, quoteDeadline: lab(rfq.quote_deadline), decideBy: lab(rfq.decide_by) } },
      internal: { sourceKey: `rfq:${rfq.id}`, buyer } };
  }
  return none;
}

/** The worker's read: marks it as seen; when paused it gets nothing. */
export async function servicePoll(db: Db, limit = 20): Promise<{ paused: boolean; events: Array<{ seq: number; type: string; context: EventContext }> }> {
  return db.tx(async (tx) => {
    const s = (await tx.query('UPDATE jarvis_state SET last_seen_at = clock_timestamp() WHERE id = 1 RETURNING paused'))[0];
    if (s.paused) return { paused: true, events: [] };
    const evs = await tx.query(
      `SELECT e.seq, e.type, e.case_id, e.target_id, e.payload FROM outbox_events e
        WHERE NOT EXISTS (SELECT 1 FROM jarvis_event_acks a WHERE a.event_seq = e.seq) ORDER BY e.seq LIMIT $1`, [limit]);
    const events = [];
    for (const e of evs) events.push({ seq: Number(e.seq), type: e.type as string, context: (await build(tx, e)).ctx });
    return { paused: false, events };
  });
}

export async function serviceAck(db: Db, seq: unknown): Promise<{ acked: boolean }> {
  const n = typeof seq === 'string' && /^\d{1,15}$/.test(seq) ? Number(seq) : NaN;
  if (!Number.isInteger(n)) throw new ServiceError(422, 'invalid_input', 'event seq must be a number');
  return db.tx(async (tx) => {
    if ((await tx.query('SELECT paused FROM jarvis_state WHERE id = 1'))[0].paused) throw new ServiceError(409, 'paused', 'JARVIS is paused');
    if (!(await tx.query('SELECT 1 FROM outbox_events WHERE seq = $1', [n]))[0]) throw new ServiceError(404, 'not_found', 'Not found');
    await tx.query('INSERT INTO jarvis_event_acks (event_seq, acked_at) VALUES ($1, now_demo()) ON CONFLICT (event_seq) DO NOTHING', [n]);
    return { acked: true };
  });
}

const KINDS: Record<string, { agent: string; on: string[] }> = {
  comparison_explanation: { agent: '04', on: ['explain'] },
  revision_comparison: { agent: '04', on: ['quote'] },
  completeness_check: { agent: '02', on: ['quote'] },
  deadline_watch: { agent: 'orchestrator', on: ['deadline'] },
};
// JARVIS explains and drafts; it never ranks or recommends. A line with such a word is refused.
const FORBIDDEN = /\b(recommend\w*|best|cheapest|winner|prefer\w*|should (choose|select|pick|accept)|accept (the|this) (quote|offer))\b/i;

/** The worker proposes one task (and, with an explanation, drafts). The server decides who it is for and checks every citation. */
export async function servicePropose(db: Db, body: any): Promise<{ taskId: string; created: boolean; drafts: number }> {
  try {
    return await db.tx(async (tx) => {
      if ((await tx.query('SELECT paused FROM jarvis_state WHERE id = 1'))[0].paused) throw new ServiceError(409, 'paused', 'JARVIS is paused');
      const seq = body?.eventSeq;
      if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 1) throw new ServiceError(422, 'invalid_input', 'eventSeq is required');
      const ev = (await tx.query('SELECT seq, type, case_id, target_id, payload FROM outbox_events WHERE seq = $1', [seq]))[0];
      if (!ev) throw new ServiceError(404, 'not_found', 'Not found');
      const b = await build(tx, ev);
      const def = typeof body.kind === 'string' ? KINDS[body.kind] : undefined;
      if (!def || !def.on.includes(b.ctx.kind)) throw new ServiceError(422, 'invalid_input', 'This kind of task is not allowed for this event');
      if (body.kind === 'revision_comparison' && !b.internal.revised) throw new ServiceError(422, 'invalid_input', 'A first revision has nothing to compare with');
      const lines = body.lines;
      if (!Array.isArray(lines) || lines.length < 1 || lines.length > 12) throw new ServiceError(422, 'invalid_input', 'lines must hold 1 to 12 items');
      const clean: Array<{ text: string; cites: string[] }> = [];
      for (const l of lines) {
        if (!l || typeof l.text !== 'string' || l.text.trim().length < 1 || l.text.length > 400) throw new ServiceError(422, 'invalid_input', 'A line needs a text of 1 to 400 characters');
        if (!Array.isArray(l.cites) || l.cites.length < 1 || l.cites.some((c: unknown) => typeof c !== 'string' || !b.ctx.cites.includes(c))) {
          throw new ServiceError(422, 'invalid_input', 'Every line needs at least one citation, and only of what this task may read');
        }
        if (FORBIDDEN.test(l.text)) throw new ServiceError(422, 'invalid_input', 'JARVIS does not rank or recommend');
        clean.push({ text: l.text.trim(), cites: [...new Set(l.cites as string[])] });
      }
      const drafts = body.drafts === undefined ? [] : body.drafts;
      if (!Array.isArray(drafts) || (drafts.length > 0 && body.kind !== 'comparison_explanation')) throw new ServiceError(422, 'invalid_input', 'Drafts belong to a comparison explanation');
      for (const d of drafts) {
        if (!d || typeof d.cite !== 'string' || !b.internal.draftable?.[d.cite]) throw new ServiceError(422, 'invalid_input', 'A draft must be about a current quote with gaps in this comparison');
        if (typeof d.body !== 'string' || d.body.trim().length < 1 || d.body.trim().length > 500 || FORBIDDEN.test(d.body)) throw new ServiceError(422, 'invalid_input', 'A draft needs a text of 1 to 500 characters');
      }
      const audience = body.kind === 'comparison_explanation' ? b.internal.audience : body.kind === 'completeness_check' ? b.internal.supplier : b.internal.buyer;
      const made = (await tx.query(
        `INSERT INTO jarvis_tasks (id, case_id, kind, agent, source_key, snapshot_id, revision_id, audience_user_id, audience_org_id, lines, event_seq, created_at)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now_demo()) ON CONFLICT (source_key, kind) DO NOTHING RETURNING id`,
        [b.caseId, body.kind, def.agent, b.internal.sourceKey, b.internal.snapshotId ?? null, b.internal.revisionId ?? null, audience.userId, audience.orgId, JSON.stringify(clean), seq]))[0];
      const taskId = made?.id ?? (await tx.query('SELECT id FROM jarvis_tasks WHERE source_key = $1 AND kind = $2', [b.internal.sourceKey, body.kind]))[0].id;
      let n = 0;
      for (const d of drafts) {
        const to = b.internal.draftable[d.cite];
        const row = (await tx.query(
          `INSERT INTO jarvis_drafts (id, task_id, case_id, revision_id, reviewer_user_id, reviewer_org_id, audience_user_id, audience_org_id, body, created_at)
           VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, now_demo()) ON CONFLICT (task_id, audience_user_id) DO NOTHING RETURNING id`,
          [taskId, b.caseId, to.revisionId, audience.userId, audience.orgId, to.userId, to.orgId, d.body.trim()]))[0];
        if (row) n += 1;
      }
      if (made) {
        // The audit names the system, the kind and the counts; never the text.
        await tx.query(
          `INSERT INTO audit_events (at, actor_user_id, actor_org_id, action, case_id, case_version, target_type, target_id, result, status_code, reason_code, reason_text, before, after)
           VALUES (now_demo(), NULL, NULL, 'jarvis.task.proposed', $1, NULL, 'jarvis_task', $2, 'ok', 200, 'system.jarvis', NULL, NULL, $3)`,
          [b.caseId, taskId, JSON.stringify({ kind: body.kind, agent: def.agent, lines: clean.length, drafts: n })]);
      }
      return { taskId, created: !!made, drafts: n };
    });
  } catch (e) {
    if (e instanceof ServiceError && e.status === 422) await db.tx((tx) => tx.query('UPDATE jarvis_state SET refused = refused + 1 WHERE id = 1'));
    throw e;
  }
}
