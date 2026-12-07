// m2 engine actions: request (RFQ), invitations, private quotes, revisions, gaps, the expiry sweep and
// organization status. Called only from workflow.apply (one transaction). Design review 3.3, 4.2, 4.3.
// Amounts, masses and fineness stay decimal strings here and numeric in SQL: no floats.
import type { Tx } from '../db/db.js';
import type { Actor } from './actor.js';
import { EngineError } from './errors.js';
import { derive, type CaseStatus } from './transitions.js';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const LIVE = ['under_review', 'correction_requested'];
export const INSURANCE = ['in freight', 'included in price', 'excluded'];
export const TAX = ['excluded', 'included'];
export const PRICE_BASES = ['per fine gram', 'per gross gram'];
export const REQUEST_PRICE_BASIS = 'per fine gram';
export const DEMO_CURRENCY = 'SYN';

export interface Extra {
  action: string; caseId: string | null; caseVersion: number | null; targetType: string; targetId: string;
  before: unknown; after: unknown; outbox: string; supplierOrgId: string | null; outboxPayload: Record<string, unknown>;
  /** 'engine' = written by the engine inside the actor's own action (m4 room.open); default: the expiry sweep. */
  by?: 'engine';
  /** Audit reason code of an engine-written event (default: engine.room_open). */
  reasonCode?: string;
}

export interface Change {
  caseId: string | null;
  caseVersion: number | null;
  targetType: string;
  targetId: string;
  targetVersion: number | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  outboxPayload: Record<string, unknown>;
  result: Record<string, unknown>;
  /** Organization an outbox event is about; only that supplier and the buyer may read it. */
  supplierOrgId?: string | null;
  /** m4: the event belongs to a room; only its active participants may read it. */
  roomId?: string | null;
  /** m4: the event is about a private note; only that organization may read it. */
  privateOrgId?: string | null;
  /** m5: the outbox type, when one action has more than one outcome (a draft approved or blocked). */
  outbox?: string;
  /** m5: the event is for the buyer's organization only. */
  buyerOnly?: boolean;
  /** Further events written in the same transaction by the system (the expiry sweep). */
  extras?: Extra[];
}

// ---------- input helpers (422) ----------
export const bad = (m: string) => new EngineError('invalid_input', m);

function text(v: unknown, name: string, max = 80): string {
  if (typeof v !== 'string' || v.trim() === '') throw bad(`${name} is required`);
  const t = v.trim();
  if (t.length > max) throw bad(`${name} is longer than ${max} characters`);
  return t;
}

/** A decimal string such as "49.70" (no sign, no exponent, no thousands separator). Returns the cleaned string. */
export function decimal(v: unknown, name: string, scale: number, intDigits = 12): string {
  if (typeof v !== 'string') throw bad(`${name} must be a decimal number written as text, such as "49.70"`);
  const t = v.trim();
  const re = new RegExp(`^\\d{1,${intDigits}}(\\.\\d{1,${scale}})?$`);
  if (!re.test(t)) throw bad(`${name} must be a number with at most ${scale} decimal places`);
  return t;
}
const isZero = (d: string) => /^0+(\.0+)?$/.test(d);
const blank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

function choice(v: unknown, name: string, allowed: string[]): string {
  if (typeof v !== 'string' || !allowed.includes(v.trim())) throw bad(`${name} must be one of: ${allowed.join(', ')}`);
  return v.trim();
}

/** Demo time: "D2 17:00" or "D5" (= D5 00:00). Returns an ISO timestamp on the demo calendar. */
export function demoTime(v: unknown, name: string, epoch: Date): string {
  if (typeof v !== 'string') throw bad(`${name} is required, as a demo time such as "D2 17:00"`);
  const m = /^D(\d{1,3})(?:\s+([01]?\d|2[0-3]):([0-5]\d))?$/i.exec(v.trim());
  if (!m) throw bad(`${name} must be a demo time such as "D2 17:00" or "D5"`);
  const mins = Number(m[1]) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return new Date(epoch.getTime() + mins * 60000).toISOString();
}

export async function clock(tx: Tx): Promise<{ epoch: Date; now: Date }> {
  const r = (await tx.query('SELECT epoch, current_at FROM demo_clock WHERE id = 1'))[0];
  return { epoch: new Date(r.epoch), now: new Date(r.current_at) };
}

export function reason(v: unknown, required: boolean): string | null {
  if (blank(v)) { if (required) throw bad('A reason is required'); return null; }
  if (typeof v !== 'string') throw bad('The reason must be text');
  const t = v.trim();
  if (t.length > 500) throw bad('The reason is longer than 500 characters');
  return t;
}

// ---------- case recompute (status, responsible, next action, deadline, gaps, version + 1) ----------
export async function recompute(tx: Tx, c: any): Promise<{ version: number; status: CaseStatus; gaps: number }> {
  const rfq = (await tx.query('SELECT * FROM rfqs WHERE case_id = $1', [c.id]))[0];
  const { now } = await clock(tx);
  let status: CaseStatus = c.status;
  let gaps = 0;
  let deadline: string | null = null;
  let supplierUser: string | null = null;
  if (!rfq || rfq.status === 'draft') status = c.status === 'Cancelled' ? 'Cancelled' : 'Draft';
  else if (rfq.status === 'open') {
    const live = (await tx.query(
      `SELECT count(*)::int AS n FROM quotes q JOIN invitations i ON i.id = q.invitation_id
        WHERE q.case_id = $1 AND q.status = ANY($2) AND i.status <> 'revoked'`, [c.id, LIVE]))[0].n as number;
    // m3: an open correction puts the case with that supplier; an answered one is a "Revised quote under review".
    const returned = (await tx.query(
      `SELECT r.submitted_by FROM quotes q JOIN invitations i ON i.id = q.invitation_id
         JOIN quote_revisions r ON r.quote_id = q.id AND r.revision_no = q.current_revision_no
         JOIN correction_requests cr ON cr.revision_id = r.id JOIN organizations o ON o.id = cr.supplier_org_id
        WHERE q.case_id = $1 AND q.status = 'correction_requested' AND i.status <> 'revoked' ORDER BY cr.requested_at, o.letter, cr.id LIMIT 1`, [c.id]))[0];
    const answered = (await tx.query(
      `SELECT count(*)::int AS n FROM quotes q JOIN invitations i ON i.id = q.invitation_id
         JOIN quote_revisions p ON p.quote_id = q.id AND p.revision_no = q.current_revision_no - 1
         JOIN correction_requests cr ON cr.revision_id = p.id
        WHERE q.case_id = $1 AND q.status = 'under_review' AND i.status <> 'revoked'`, [c.id]))[0].n as number;
    supplierUser = returned?.submitted_by ?? null;
    status = live === 0 ? 'Request issued' : returned ? 'Correction requested' : answered > 0 ? 'Revised quote under review' : 'Quotes under review';
    gaps = (await tx.query(
      `SELECT count(*)::int AS n FROM gaps g JOIN quotes q ON q.id = g.quote_id JOIN invitations i ON i.id = q.invitation_id
        WHERE g.case_id = $1 AND g.status = 'open' AND q.status = ANY($2) AND i.status <> 'revoked'`, [c.id, LIVE]))[0].n as number;
    deadline = new Date(now < new Date(rfq.quote_deadline) ? rfq.quote_deadline : rfq.decide_by).toISOString();
  } else if (rfq.status === 'expired') status = 'Expired';
  else if (rfq.status === 'cancelled') status = 'Cancelled';
  const d = derive(status, c.created_by, supplierUser);
  const version = c.version + 1;
  await tx.query(
    `UPDATE cases SET status = $2, responsible_user_id = $3, next_action = $4, deadline = $5, open_gaps = $6, version = $7,
            next_action_changed_at = CASE WHEN next_action IS DISTINCT FROM $4 THEN now_demo() ELSE next_action_changed_at END
      WHERE id = $1`, [c.id, status, d.responsible, d.nextAction, deadline, gaps, version]);
  return { version, status, gaps };
}

// ---------- request ----------
interface RfqInput {
  metal: string; grossG: string; fineness: string; currency: string; priceBasis: string; region: string;
  deliveryFrom: string; deliveryTo: string; quoteDeadline: string; decideBy: string; invitees: string[];
}

async function readRfqInput(tx: Tx, payload: Record<string, unknown>, buyerOrgId: string): Promise<RfqInput> {
  const { epoch } = await clock(tx);
  const metal = text(payload.metal, 'Metal');
  const grossG = decimal(payload.grossG, 'Gross mass', 3, 11);
  if (isZero(grossG)) throw bad('Gross mass must be more than 0');
  const fineness = decimal(payload.fineness, 'Fineness', 1, 4);
  if (isZero(fineness) || Number(fineness.split('.')[0]) > 1000 || (Number(fineness.split('.')[0]) === 1000 && /\.[1-9]/.test(fineness))) {
    throw bad('Fineness must be more than 0 and at most 1000.0 ‰');
  }
  if (payload.currency !== DEMO_CURRENCY) throw bad(`The demo uses the synthetic currency ${DEMO_CURRENCY} only`);
  const priceBasis = blank(payload.priceBasis) ? REQUEST_PRICE_BASIS : String(payload.priceBasis).trim();
  if (priceBasis !== REQUEST_PRICE_BASIS) throw bad(`A request is priced ${REQUEST_PRICE_BASIS} in this demo`);
  const region = text(payload.region, 'Region');
  const deliveryFrom = demoTime(payload.deliveryFrom, 'Delivery window start', epoch);
  const deliveryTo = demoTime(payload.deliveryTo, 'Delivery window end', epoch);
  const quoteDeadline = demoTime(payload.quoteDeadline, 'Quote deadline', epoch);
  const decideBy = demoTime(payload.decideBy, 'Decide by', epoch);
  if (deliveryFrom > deliveryTo) throw bad('The delivery window ends before it starts');
  if (quoteDeadline >= decideBy) throw bad('Decide by must be later than the quote deadline');
  const raw = payload.invitees === undefined || payload.invitees === null ? [] : payload.invitees;
  if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string' || !UUID.test(x))) throw bad('invitees must be a list of organization ids');
  const invitees = [...new Set((raw as string[]).map((x) => x.toLowerCase()))];
  for (const id of invitees) await checkInvitable(tx, id, buyerOrgId);
  return { metal, grossG, fineness, currency: DEMO_CURRENCY, priceBasis, region, deliveryFrom, deliveryTo, quoteDeadline, decideBy, invitees };
}

async function checkInvitable(tx: Tx, orgId: string, buyerOrgId: string) {
  const o = (await tx.query('SELECT id, kind, status FROM organizations WHERE id = $1', [orgId]))[0];
  if (!o || o.kind !== 'trading' || o.id === buyerOrgId) throw bad('Only approved supplier organizations can be invited');
  if (o.status !== 'approved') throw new EngineError('invalid_state', 'Supplier organization not active');
}

async function saveRfq(tx: Tx, c: any, actor: Actor, inp: RfqInput): Promise<any> {
  const existing = (await tx.query('SELECT id FROM rfqs WHERE case_id = $1', [c.id]))[0];
  const cols = [inp.metal, inp.grossG, inp.fineness, inp.currency, inp.priceBasis, inp.region, inp.deliveryFrom, inp.deliveryTo, inp.quoteDeadline, inp.decideBy];
  let id: string;
  if (existing) {
    id = existing.id;
    await tx.query(
      `UPDATE rfqs SET metal = $2, gross_g = $3::numeric, fineness = $4::numeric, fine_g = round($3::numeric * $4::numeric / 1000, 3),
              currency = $5, price_basis = $6, region = $7, delivery_from = $8, delivery_to = $9, quote_deadline = $10, decide_by = $11,
              updated_at = now_demo() WHERE id = $1`, [id, ...cols]);
  } else {
    const number = `RFQ-${String(Number(c.id.slice(-3))).padStart(4, '0')}`;
    id = (await tx.query(
      `INSERT INTO rfqs (id, case_id, buyer_org_id, number, status, metal, gross_g, fineness, fine_g, currency, price_basis, region,
                         delivery_from, delivery_to, quote_deadline, decide_by, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, $3, 'draft', $4, $5::numeric, $6::numeric, round($5::numeric * $6::numeric / 1000, 3), $7, $8, $9,
               $10, $11, $12, $13, now_demo(), now_demo()) RETURNING id`, [c.id, actor.orgId, number, ...cols]))[0].id;
  }
  await tx.query('DELETE FROM rfq_draft_invitees WHERE rfq_id = $1', [id]);
  for (const org of inp.invitees) {
    await tx.query('INSERT INTO rfq_draft_invitees (rfq_id, case_id, supplier_org_id) VALUES ($1, $2, $3)', [id, c.id, org]);
  }
  return (await tx.query('SELECT id, number, fine_g::text AS fine_g FROM rfqs WHERE id = $1', [id]))[0];
}

/** One invitation plus a supplier assignment for each member of that organization who may quote. */
async function invite(tx: Tx, rfqId: string, caseId: string, orgId: string, actor: Actor): Promise<string> {
  const inv = (await tx.query(
    `INSERT INTO invitations (id, rfq_id, case_id, supplier_org_id, status, invited_at, invited_by)
     VALUES (gen_random_uuid(), $1, $2, $3, 'active', now_demo(), $4) RETURNING id`, [rfqId, caseId, orgId, actor.userId]))[0].id as string;
  await tx.query(
    `INSERT INTO case_assignments (id, case_id, user_id, org_id, role, permissions, status, created_at)
     SELECT gen_random_uuid(), $1, m.user_id, m.org_id, 'supplier', ARRAY['case.view', 'quote.submit'], 'active', now_demo()
       FROM memberships m WHERE m.org_id = $2 AND m.status = 'active' AND 'quote.submit' = ANY(m.permissions)
     ON CONFLICT (case_id, user_id) DO UPDATE SET status = 'active', permissions = EXCLUDED.permissions`, [caseId, orgId]);
  return inv;
}

// ---------- quotes ----------
interface QuoteInput { unitPrice: string; freight: string | null; insurance: string | null; taxStatus: string | null; validUntil: string }

async function readQuoteInput(tx: Tx, payload: Record<string, unknown>, rfq: any): Promise<QuoteInput> {
  const { epoch, now } = await clock(tx);
  // G-Currency: the revision's currency and price basis must match the request (422).
  if (payload.currency !== rfq.currency || payload.priceBasis !== rfq.price_basis) throw bad('Price basis differs from request');
  const unitPrice = decimal(payload.unitPrice, 'Unit price', 4);
  if (isZero(unitPrice)) throw bad('Unit price must be more than 0');
  const freight = blank(payload.freight) ? null : decimal(payload.freight, 'Freight', 2);
  const insurance = blank(payload.insurance) ? null : choice(payload.insurance, 'Insurance', INSURANCE);
  const taxStatus = blank(payload.taxStatus) ? null : choice(payload.taxStatus, 'Tax status', TAX);
  const validUntil = demoTime(payload.validUntil, 'Valid until', epoch);
  if (new Date(validUntil) <= now) throw bad('Valid until must be later than the demo clock');
  return { unitPrice, freight, insurance, taxStatus, validUntil };
}

export const conflict = (m: string) => new EngineError('invalid_state', m);

// ---------- the actions ----------
export async function performM2(tx: Tx, action: string, actor: Actor, payload: Record<string, unknown>,
  locked: { lockedCase?: any; lockedInvitation?: any; lockedOrg?: any; lockedRoom?: any; lockedJarvis?: any }): Promise<Change | null> {
  const c = locked.lockedCase;
  switch (action) {
    case 'rfq.save': case 'rfq.publish': {
      const inp = await readRfqInput(tx, payload, actor.orgId);
      const publish = action === 'rfq.publish';
      if (publish) {
        const { now } = await clock(tx);
        if (inp.invitees.length === 0) throw bad('Tick at least one supplier organization to invite');
        if (new Date(inp.quoteDeadline) <= now) throw bad('The quote deadline must be later than the demo clock');
      }
      const rfq = await saveRfq(tx, c, actor, inp);
      const invitations: Array<{ id: string; supplierOrgId: string }> = [];
      if (publish) {
        await tx.query(`UPDATE rfqs SET status = 'open', published_at = now_demo(), updated_at = now_demo() WHERE id = $1`, [rfq.id]);
        for (const org of inp.invitees) invitations.push({ id: await invite(tx, rfq.id, c.id, org, actor), supplierOrgId: org });
        await tx.query('DELETE FROM rfq_draft_invitees WHERE rfq_id = $1', [rfq.id]);
      }
      const r = await recompute(tx, c);
      return {
        caseId: c.id, caseVersion: r.version, targetType: 'rfq', targetId: rfq.id, targetVersion: r.version,
        before: { status: c.status, version: c.version },
        after: { status: r.status, version: r.version, rfq: rfq.number, rfqStatus: publish ? 'open' : 'draft', invited: publish ? invitations.length : inp.invitees.length },
        reason: null, outboxPayload: { rfq: rfq.number },
        result: { caseId: c.id, status: r.status, rfqId: rfq.id, number: rfq.number, rfqStatus: publish ? 'open' : 'draft', fineG: rfq.fine_g, ...(publish ? { invitations } : {}) },
      };
    }
    case 'invitation.add': {
      const rfq = (await tx.query('SELECT * FROM rfqs WHERE case_id = $1', [c.id]))[0];
      const { now } = await clock(tx);
      if (now >= new Date(rfq.quote_deadline)) throw conflict('Quote deadline passed');
      const org = payload.supplierOrgId;
      if (typeof org !== 'string' || !UUID.test(org)) throw bad('supplierOrgId is required');
      await checkInvitable(tx, org.toLowerCase(), actor.orgId);
      const dup = (await tx.query('SELECT 1 FROM invitations WHERE rfq_id = $1 AND supplier_org_id = $2', [rfq.id, org.toLowerCase()]))[0];
      if (dup) throw conflict('This supplier organization already has an invitation on this request');
      const id = await invite(tx, rfq.id, c.id, org.toLowerCase(), actor);
      const r = await recompute(tx, c);
      return {
        caseId: c.id, caseVersion: r.version, targetType: 'invitation', targetId: id, targetVersion: 1,
        before: null, after: { status: 'active', version: r.version }, reason: null, supplierOrgId: org.toLowerCase(),
        outboxPayload: {}, result: { caseId: c.id, status: r.status, invitationId: id },
      };
    }
    case 'invitation.revoke': {
      const id = payload.invitationId;
      if (typeof id !== 'string' || !UUID.test(id)) throw bad('invitationId is required');
      const inv = (await tx.query('SELECT * FROM invitations WHERE id = $1 AND case_id = $2 FOR UPDATE', [id, c.id]))[0];
      if (!inv) throw new EngineError('not_found');
      if (inv.status === 'revoked') throw conflict('Invitation revoked');
      if (inv.status === 'closed') throw conflict('This invitation is closed');
      const why = reason(payload.reason, true);
      await tx.query(`UPDATE invitations SET status = 'revoked', revoked_at = now_demo(), revoke_reason = $2, version = version + 1 WHERE id = $1`, [inv.id, why]);
      const ended = await tx.query(
        `UPDATE case_assignments SET status = 'revoked' WHERE case_id = $1 AND org_id = $2 AND role = 'supplier' AND status = 'active' RETURNING user_id`,
        [c.id, inv.supplier_org_id]);
      const r = await recompute(tx, c);
      return {
        caseId: c.id, caseVersion: r.version, targetType: 'invitation', targetId: inv.id, targetVersion: inv.version + 1,
        before: { status: inv.status }, after: { status: 'revoked', assignmentsRevoked: ended.length, version: r.version }, reason: why,
        supplierOrgId: inv.supplier_org_id, outboxPayload: {}, result: { caseId: c.id, status: r.status, invitationId: inv.id, invitationStatus: 'revoked' },
      };
    }
    case 'rfq.cancel': {
      const rfq = (await tx.query('SELECT * FROM rfqs WHERE case_id = $1', [c.id]))[0];
      const why = reason(payload.reason, false);
      await tx.query(`UPDATE rfqs SET status = 'cancelled', updated_at = now_demo() WHERE id = $1`, [rfq.id]);
      await tx.query(`UPDATE invitations SET status = 'closed', version = version + 1 WHERE rfq_id = $1 AND status IN ('active', 'quoted')`, [rfq.id]);
      const r = await recompute(tx, c);
      return {
        caseId: c.id, caseVersion: r.version, targetType: 'rfq', targetId: rfq.id, targetVersion: r.version,
        before: { status: c.status, version: c.version }, after: { status: r.status, version: r.version }, reason: why,
        outboxPayload: { status: r.status }, result: { caseId: c.id, status: r.status },
      };
    }
    case 'quote.submit': case 'quote.revise': case 'quote.withdraw': {
      const inv = locked.lockedInvitation;
      const rfq = (await tx.query('SELECT *, fine_g::text AS fine_g_text FROM rfqs WHERE id = $1', [inv.rfq_id]))[0];
      const quote = (await tx.query(
        `SELECT q.*, r.valid_until, r.id AS revision_id FROM quotes q
           JOIN quote_revisions r ON r.quote_id = q.id AND r.revision_no = q.current_revision_no WHERE q.invitation_id = $1`, [inv.id]))[0];
      const { now } = await clock(tx);
      // G-Window: an answer to a correction is possible until decide-by; after it the reason is named exactly.
      if (quote?.status === 'correction_requested' && action !== 'quote.withdraw' && now >= new Date(rfq.decide_by)) throw conflict('Decide-by passed');
      if (rfq.status !== 'open' || inv.status === 'closed') throw conflict('The request is not open');
      if (quote?.status === 'expired' || (quote && LIVE.includes(quote.status) && new Date(quote.valid_until) <= now)) throw conflict('Quote expired');
      if (quote?.status === 'withdrawn') throw conflict('Withdrawn by the supplier');
      if (action === 'quote.withdraw') {
        if (!quote) throw conflict('There is no quote to withdraw');
        await tx.query(`UPDATE quotes SET status = 'withdrawn', ended_at = now_demo() WHERE id = $1`, [quote.id]);
        await tx.query('UPDATE invitations SET version = version + 1 WHERE id = $1', [inv.id]);
        const r = await recompute(tx, c);
        return {
          caseId: c.id, caseVersion: r.version, targetType: 'quote', targetId: quote.id, targetVersion: inv.version + 1,
          before: { status: quote.status }, after: { status: 'withdrawn' }, reason: reason(payload.reason, false),
          supplierOrgId: inv.supplier_org_id, outboxPayload: { revisionNo: quote.current_revision_no },
          result: { caseId: c.id, quoteId: quote.id, quoteStatus: 'withdrawn' },
        };
      }
      if (action === 'quote.submit' && quote) throw conflict('A quote already exists: submit a further revision instead');
      if (action === 'quote.revise' && !quote) throw conflict('There is no quote yet: submit revision 1 first');
      // G-Window: free revisions until the quote deadline; after it only an answer to a correction, until decide-by.
      if (now >= new Date(rfq.quote_deadline)) {
        if (quote?.status !== 'correction_requested') throw conflict('Quote deadline passed');
        if (now >= new Date(rfq.decide_by)) throw conflict('Decide-by passed');
      }
      const inp = await readQuoteInput(tx, payload, rfq);
      const basisMass = rfq.price_basis === 'per fine gram' ? 'fine_g' : 'gross_g';
      const positive = (await tx.query(`SELECT round($1::numeric * ${basisMass}, 2) > 0 AS ok FROM rfqs WHERE id = $2`, [inp.unitPrice, rfq.id]))[0].ok;
      if (!positive) throw bad('The goods total rounds to 0.00: give a higher unit price');
      let quoteId: string; let revisionNo: number;
      if (!quote) {
        revisionNo = 1;
        quoteId = (await tx.query(
          `INSERT INTO quotes (id, invitation_id, rfq_id, case_id, supplier_org_id, status, current_revision_no, created_at)
           VALUES (gen_random_uuid(), $1, $2, $3, $4, 'under_review', 1, now_demo()) RETURNING id`, [inv.id, rfq.id, c.id, inv.supplier_org_id]))[0].id;
      } else {
        quoteId = quote.id; revisionNo = quote.current_revision_no + 1;
        await tx.query(`UPDATE gaps SET status = 'closed_by_revision' WHERE quote_id = $1 AND status = 'open'`, [quoteId]);
      }
      const rev = (await tx.query(
        `INSERT INTO quote_revisions (id, quote_id, rfq_id, case_id, supplier_org_id, revision_no, currency, price_basis, unit_price, goods_total,
                                      freight, insurance, tax_status, valid_until, submitted_at, submitted_by)
         SELECT gen_random_uuid(), $1, r.id, r.case_id, $2, $3, r.currency, r.price_basis, $4::numeric, round($4::numeric * r.${basisMass}, 2),
                $5::numeric, $6, $7, $8, now_demo(), $9 FROM rfqs r WHERE r.id = $10
         RETURNING id, goods_total::text AS goods_total`,
        [quoteId, inv.supplier_org_id, revisionNo, inp.unitPrice, inp.freight, inp.insurance, inp.taxStatus, inp.validUntil, actor.userId, rfq.id]))[0];
      const gaps: string[] = [];
      if (inp.freight === null) gaps.push('freight');
      if (inp.insurance === null) gaps.push('insurance');
      if (inp.taxStatus === null) gaps.push('tax');
      for (const f of gaps) {
        await tx.query(`INSERT INTO gaps (id, revision_id, quote_id, case_id, supplier_org_id, field, status) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, 'open')`,
          [rev.id, quoteId, c.id, inv.supplier_org_id, f]);
      }
      await tx.query(`UPDATE quotes SET status = 'under_review', current_revision_no = $2 WHERE id = $1`, [quoteId, revisionNo]);
      await tx.query(`UPDATE invitations SET status = 'quoted', version = version + 1 WHERE id = $1`, [inv.id]);
      const r = await recompute(tx, c);
      return {
        caseId: c.id, caseVersion: r.version, targetType: 'quote_revision', targetId: rev.id, targetVersion: inv.version + 1,
        before: quote ? { revisionNo: quote.current_revision_no } : null, after: { revisionNo, gaps: gaps.length }, reason: null,
        supplierOrgId: inv.supplier_org_id, outboxPayload: { revisionNo, gaps: gaps.length },
        result: { caseId: c.id, quoteId, revisionId: rev.id, revisionNo, goodsTotal: rev.goods_total, currency: rfq.currency, gaps, quoteStatus: 'under_review' },
      };
    }
    case 'comparison.snapshot': case 'correction.request': {
      const m3 = await import('./m3.js');
      return action === 'comparison.snapshot' ? m3.snapshot(tx, c, actor) : m3.requestCorrection(tx, c, actor, payload);
    }
    case 'room.open': return (await import('./m4.js')).openRoom(tx, c, actor, payload);
    case 'room.message.post': case 'room.agenda.add': case 'room.agenda.resolve': case 'room.note.add': case 'room.participant.revoke': case 'room.close':
      return (await import('./m4.js')).roomAction(tx, action, c, locked.lockedRoom, actor, payload);
    case 'org.suspend': case 'org.reinstate': {
      const o = locked.lockedOrg;
      const why = reason(payload.reason, true);
      const status = action === 'org.suspend' ? 'suspended' : 'approved';
      await tx.query('UPDATE organizations SET status = $2 WHERE id = $1', [o.id, status]);
      return {
        caseId: null, caseVersion: null, targetType: 'organization', targetId: o.id, targetVersion: null,
        before: { status: o.status }, after: { status }, reason: why, outboxPayload: { orgId: o.id, status },
        result: { orgId: o.id, status },
      };
    }
    case 'jarvis.explain.request': return (await import('./m5.js')).explainRequest(tx, c, actor, payload);
    case 'jarvis.draft.approve': case 'jarvis.draft.reject': return (await import('./m5.js')).draftDecide(tx, action, c, actor, payload);
    case 'jarvis.pause': case 'jarvis.resume': return (await import('./m5.js')).jarvisSwitch(tx, action, locked.lockedJarvis, actor);
    default: return null;
  }
}

// ---------- the expiry sweep (runs inside clock.advance, as the system) ----------
export async function sweep(tx: Tx): Promise<Extra[]> {
  const extras: Extra[] = [];
  const touched = new Map<string, Array<Omit<Extra, 'caseVersion'>>>();
  const add = (caseId: string, e: Omit<Extra, 'caseVersion'>) => { if (!touched.has(caseId)) touched.set(caseId, []); touched.get(caseId)!.push(e); };
  const open = await tx.query(`SELECT r.* FROM rfqs r WHERE r.status = 'open' ORDER BY r.case_id`);
  const { now } = await clock(tx);
  for (const rfq of open) {
    const c = (await tx.query('SELECT * FROM cases WHERE id = $1 FOR UPDATE', [rfq.case_id]))[0];
    const stale = await tx.query(
      `UPDATE quotes q SET status = 'expired', ended_at = now_demo()
         FROM quote_revisions r WHERE r.quote_id = q.id AND r.revision_no = q.current_revision_no
          AND q.rfq_id = $1 AND q.status = ANY($2) AND r.valid_until <= now_demo()
       RETURNING q.id, q.supplier_org_id, r.valid_until, q.current_revision_no`, [rfq.id, LIVE]);
    for (const q of stale) {
      add(c.id, { action: 'quote.expire', caseId: c.id, targetType: 'quote', targetId: q.id, before: { status: 'under_review' },
        after: { status: 'expired', validUntil: new Date(q.valid_until).toISOString() }, outbox: 'quote.expired', supplierOrgId: q.supplier_org_id,
        outboxPayload: { revisionNo: q.current_revision_no } });
    }
    const live = (await tx.query(
      `SELECT count(*)::int AS n FROM quotes q JOIN invitations i ON i.id = q.invitation_id
        WHERE q.rfq_id = $1 AND q.status = ANY($2) AND i.status <> 'revoked'`, [rfq.id, LIVE]))[0].n as number;
    const pastDeadline = now >= new Date(rfq.quote_deadline);
    const pastDecide = now >= new Date(rfq.decide_by);
    if (pastDecide || (pastDeadline && live === 0)) {
      await tx.query(`UPDATE rfqs SET status = 'expired', updated_at = now_demo() WHERE id = $1`, [rfq.id]);
      await tx.query(`UPDATE invitations SET status = 'closed', version = version + 1 WHERE rfq_id = $1 AND status IN ('active', 'quoted')`, [rfq.id]);
      add(c.id, { action: 'rfq.expire', caseId: c.id, targetType: 'rfq', targetId: rfq.id, before: { status: 'open' },
        after: { status: 'expired', why: pastDecide ? 'decide-by passed' : 'no valid quote after the quote deadline' }, outbox: 'rfq.expired',
        supplierOrgId: null, outboxPayload: {} });
    }
    const deadlineMoved = pastDeadline && c.deadline && new Date(c.deadline).getTime() !== new Date(rfq.decide_by).getTime();
    if (touched.has(c.id) || deadlineMoved) {
      const r = await recompute(tx, c);
      for (const e of touched.get(c.id) ?? []) extras.push({ ...e, caseVersion: r.version });
    }
  }
  return extras;
}
