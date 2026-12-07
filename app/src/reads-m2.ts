// m2 read side: the request, invitations, quotes, revisions and gaps. Every query runs under RLS as the
// signed-in person (role pmgt_app) or as the operator; nothing here writes. A supplier never reads the case
// row, the invitation list or another supplier's rows: the database policies of migration 003 decide that,
// these functions only shape what the policies let through. Amounts stay decimal strings (numeric::text).
import { asReader, type Db, type Tx } from './db/db.js';
import type { Actor } from './engine/actor.js';
import { clockLabel, type CaseView } from './reads.js';
import { liveSet } from './engine/m3.js';

const scope = (a: Actor) => ({ role: 'app' as const, userId: a.userId, orgId: a.orgId });
const LIVE = ['under_review', 'correction_requested'];

/** "50.1000" → "50.10": at least two decimals, no trailing zeros after them. String work only. */
export const trimPrice = (s: string) => (s.includes('.') ? s.replace(/(\.\d{2}\d*?)0+$/, '$1') : `${s}.00`);
/** "50049.90" → "50,049.90" for the screen. String work only. */
export const group = (s: string) => { const [i, d] = s.split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d !== undefined ? `.${d}` : ''); };

interface Clock { epoch: Date; now: Date }
async function clock(tx: Tx): Promise<Clock> {
  const r = (await tx.query('SELECT epoch, current_at FROM demo_clock WHERE id = 1'))[0];
  return { epoch: new Date(r.epoch), now: new Date(r.current_at) };
}
const label = (k: Clock, v: unknown) => clockLabel(k.epoch, new Date(v as string)).label;
const dayLabel = (k: Clock, v: unknown) => label(k, v).replace(/ 00:00$/, '');
const isoOf = (v: unknown) => new Date(v as string).toISOString();

export interface RfqView {
  id: string; number: string; status: string; metal: string; grossG: string; fineness: string; fineG: string; currency: string;
  priceBasis: string; region: string; deliveryFrom: string; deliveryTo: string; quoteDeadline: string; decideBy: string;
  quoteDeadlineAt: string; decideByAt: string; publishedAt: string | null; beforeDeadline: boolean; beforeDecideBy: boolean; hoursLeft: string | null;
}
export interface GapView { id: string; field: string; status: string }
export interface RevisionView {
  id: string; revisionNo: number; currency: string; priceBasis: string; unitPrice: string; goodsTotal: string; freight: string | null; goodsPlusFreight: string | null;
  insurance: string | null; taxStatus: string | null; validUntil: string; validUntilAt: string; submittedAt: string; submittedBy: string;
  state: 'current' | 'superseded'; gaps: GapView[];
  /** m3: the buyer returned this revision with a reason (it is kept as submitted). */
  correction: { id: string; reason: string; requestedAt: string } | null;
}
export interface QuoteView {
  id: string; supplierOrgId: string; status: string; label: string; currentRevisionNo: number; validUntil: string; valid: boolean;
  openGaps: string[]; revisions: RevisionView[];
}
export interface InvitationView {
  id: string; supplierOrgId: string; supplier: string; letter: string; status: string; label: string; version: number;
  invitedAt: string; revokeReason: string | null; orgStatus: string; quote: QuoteView | null;
}

async function rfqOf(tx: Tx, caseId: string, k: Clock): Promise<RfqView | null> {
  const r = (await tx.query(
    `SELECT id, number, status, metal, gross_g::text AS gross_g, fineness::text AS fineness, fine_g::text AS fine_g, currency, price_basis, region,
            delivery_from, delivery_to, quote_deadline, decide_by, published_at FROM rfqs WHERE case_id = $1`, [caseId]))[0];
  if (!r) return null;
  const left = Math.floor((new Date(r.quote_deadline).getTime() - k.now.getTime()) / 60000);
  return {
    id: r.id, number: r.number, status: r.status, metal: r.metal, grossG: r.gross_g, fineness: r.fineness, fineG: r.fine_g, currency: r.currency,
    priceBasis: r.price_basis, region: r.region, deliveryFrom: dayLabel(k, r.delivery_from), deliveryTo: dayLabel(k, r.delivery_to),
    quoteDeadline: label(k, r.quote_deadline), decideBy: label(k, r.decide_by), quoteDeadlineAt: isoOf(r.quote_deadline), decideByAt: isoOf(r.decide_by),
    publishedAt: r.published_at ? label(k, r.published_at) : null, beforeDeadline: left > 0, beforeDecideBy: new Date(r.decide_by) > k.now,
    hoursLeft: left > 0 ? (left >= 60 ? `${Math.floor(left / 60)} h left` : `${left} min left`) : null,
  };
}

/** Quotes on a case that the reader's policies let through: all of them for the buyer, only its own for a supplier. */
async function quotesOf(tx: Tx, caseId: string, k: Clock): Promise<QuoteView[]> {
  const qs = await tx.query('SELECT id, status, current_revision_no, supplier_org_id FROM quotes WHERE case_id = $1 ORDER BY created_at, id', [caseId]);
  const revs = await tx.query(
    `SELECT r.id, r.quote_id, r.revision_no, r.currency, r.price_basis, r.unit_price::text AS unit_price, r.goods_total::text AS goods_total,
            r.freight::text AS freight,
            CASE WHEN r.freight IS NOT NULL AND r.insurance IS NOT NULL AND r.tax_status IS NOT NULL THEN (r.goods_total + r.freight)::text END AS total, r.insurance, r.tax_status, r.valid_until, r.submitted_at, coalesce(u.short_name, '—') AS by
       FROM quote_revisions r LEFT JOIN users u ON u.id = r.submitted_by WHERE r.case_id = $1 ORDER BY r.revision_no`, [caseId]);
  const corr = await tx.query('SELECT id, revision_id, reason, requested_at FROM correction_requests WHERE case_id = $1', [caseId]);
  const gaps = await tx.query(`SELECT id, revision_id, field, status FROM gaps WHERE case_id = $1 ORDER BY CASE field WHEN 'freight' THEN 1 WHEN 'insurance' THEN 2 ELSE 3 END`, [caseId]);
  return qs.map((q: any) => {
    const revisions: RevisionView[] = revs.filter((r: any) => r.quote_id === q.id).map((r: any) => ({
      id: r.id, revisionNo: r.revision_no, currency: r.currency, priceBasis: r.price_basis, unitPrice: trimPrice(r.unit_price), goodsTotal: r.goods_total,
      freight: r.freight, goodsPlusFreight: r.total, insurance: r.insurance, taxStatus: r.tax_status, validUntil: label(k, r.valid_until), validUntilAt: isoOf(r.valid_until),
      submittedAt: label(k, r.submitted_at), submittedBy: r.by, state: r.revision_no === q.current_revision_no ? 'current' as const : 'superseded' as const,
      gaps: gaps.filter((g: any) => g.revision_id === r.id).map((g: any) => ({ id: g.id, field: g.field, status: g.status })),
      correction: corr.filter((x: any) => x.revision_id === r.id).map((x: any) => ({ id: x.id, reason: x.reason, requestedAt: label(k, x.requested_at) }))[0] ?? null,
    }));
    const cur = revisions.find((r) => r.state === 'current')!;
    const lbl = q.status === 'expired' ? `Validity ended at ${cur.validUntil}` : q.status === 'withdrawn' ? 'Withdrawn by the supplier'
      : q.status === 'under_review' ? 'Under review' : q.status === 'correction_requested' ? 'Returned for correction'
      : q.status === 'selected' ? 'Selected for the discussion' : q.status === 'not_selected' ? 'Not selected' : q.status;
    return {
      id: q.id, supplierOrgId: q.supplier_org_id, status: q.status, label: lbl, currentRevisionNo: q.current_revision_no, validUntil: cur.validUntil,
      valid: LIVE.includes(q.status) && new Date(cur.validUntilAt) > k.now, openGaps: cur.gaps.filter((g) => g.status === 'open').map((g) => g.field), revisions,
    };
  });
}

export interface BuyerRequest {
  rfq: RfqView | null; draftInvitees: string[]; suppliers: Array<{ id: string; letter: string; name: string; status: string }>;
  invitations: InvitationView[];
  comparison: Comparison;
}

/** m3: the live side-by-side comparison (one column per quote of a non-revoked invitation) and what was reviewed. */
export interface CompareColumn {
  supplier: string; letter: string; quoteId: string; revision: RevisionView; status: string; openGaps: string[];
  knownTotal: string | null; validLeft: string | null; selectable: string; blocked: boolean; history: string[]; canReturn: boolean;
  /** m4: a discussion could be opened on this quote now (current, valid, under review, supplier active). */
  canOpen: boolean; gaps: GapView[];
}
export interface Comparison {
  columns: CompareColumn[];
  /** The snapshot that matches the live set, or else the newest one (then `current` is false: a quote changed). */
  reviewed: { id: string; label: string; at: string; current: boolean } | null;
  /** m4: the discussion that closed this request, if any. The comparison is then read-only. */
  discussion: { roomId: string; status: string; supplier: string; snapshot: string } | null;
}

/** The buyer's whole view of the request on her case. Call only after getCase() succeeded for the same person. */
export async function buyerRequest(db: Db, actor: Actor, caseId: string): Promise<BuyerRequest> {
  return asReader(db, scope(actor), async (tx) => {
    const k = await clock(tx);
    const rfq = await rfqOf(tx, caseId, k);
    const suppliers = (await tx.query(`SELECT id, letter, name, status FROM organizations WHERE kind = 'trading' AND id <> $1 ORDER BY letter`, [actor.orgId]))
      .map((o: any) => ({ id: o.id, letter: o.letter, name: o.name, status: o.status }));
    const draftInvitees = (await tx.query('SELECT supplier_org_id FROM rfq_draft_invitees WHERE case_id = $1', [caseId])).map((r: any) => r.supplier_org_id as string);
    const quotes = await quotesOf(tx, caseId, k);
    const invitations = (await tx.query(
      `SELECT i.id, i.supplier_org_id, i.status, i.version, i.invited_at, i.revoke_reason, o.name, o.letter, o.status AS org_status
         FROM invitations i JOIN organizations o ON o.id = i.supplier_org_id WHERE i.case_id = $1 ORDER BY o.letter`, [caseId])).map((i: any): InvitationView => {
      const quote = quotes.find((q) => q.supplierOrgId === i.supplier_org_id) ?? null;
      const lbl = i.status === 'revoked' ? 'Invitation revoked' : i.org_status !== 'approved' ? 'Supplier organization not active'
        : quote ? quote.label : i.status === 'closed' ? 'Closed without a quote' : 'Invited · no quote yet';
      return { id: i.id, supplierOrgId: i.supplier_org_id, supplier: `${i.name} (${i.letter})`, letter: i.letter, status: i.status, label: lbl,
        version: i.version, invitedAt: label(k, i.invited_at), revokeReason: i.revoke_reason, orgStatus: i.org_status, quote };
    });
    const columns: CompareColumn[] = invitations.filter((i) => i.quote && i.status !== 'revoked').map((i) => {
      const q = i.quote!; const cur = q.revisions.find((r) => r.state === 'current')!;
      const left = Math.floor((new Date(cur.validUntilAt).getTime() - k.now.getTime()) / 60000);
      const reasonNo = i.orgStatus !== 'approved' ? 'Supplier organization not active' : q.status === 'correction_requested' ? 'Returned for correction'
        : q.status === 'withdrawn' ? 'Withdrawn by the supplier' : q.status === 'expired' ? q.label : q.status === 'not_selected' ? 'Not selected' : null;
      const live = q.status === 'under_review' || q.status === 'correction_requested';
      return {
        supplier: i.supplier, letter: i.letter, quoteId: q.id, revision: cur, status: q.status, openGaps: live ? q.openGaps : cur.gaps.filter((g) => g.status === 'open').map((g) => g.field),
        knownTotal: cur.goodsPlusFreight, validLeft: live && left > 0 ? (left >= 60 ? `${Math.floor(left / 60)} h` : `${left} min`) : null,
        selectable: q.status === 'selected' ? 'selected for the discussion' : reasonNo ? `no · ${reasonNo}` : q.openGaps.length ? `yes, with ${q.openGaps.length} ${q.openGaps.length === 1 ? 'gap' : 'gaps'} to acknowledge` : 'yes',
        blocked: !!reasonNo, canReturn: q.status === 'under_review' && i.orgStatus === 'approved',
        canOpen: q.status === 'under_review' && i.orgStatus === 'approved' && left > 0, gaps: cur.gaps.filter((g) => g.status === 'open'),
        history: q.revisions.filter((r) => r.state !== 'current').map((r) => `r${r.revisionNo} ${r.correction ? 'returned for correction' : 'superseded'}`),
      };
    });
    const live = await liveSet(tx, caseId);
    const snaps = await tx.query('SELECT id, seq, hash, created_at FROM comparison_snapshots WHERE case_id = $1 ORDER BY seq DESC', [caseId]);
    const hit = snaps.find((x: any) => x.hash === live.hash) ?? snaps[0];
    const reviewed = hit ? { id: hit.id as string, label: `S-${hit.seq}`, at: label(k, hit.created_at), current: hit.hash === live.hash } : null;
    const room = (await tx.query(
      `SELECT r.id, r.status, o.name || ' (' || o.letter || ')' AS supplier, 'S-' || s.seq AS snapshot
         FROM rooms r JOIN organizations o ON o.id = r.supplier_org_id JOIN comparison_snapshots s ON s.id = r.snapshot_id WHERE r.case_id = $1`, [caseId]))[0];
    const discussion = room ? { roomId: room.id as string, status: room.status as string, supplier: room.supplier as string, snapshot: room.snapshot as string } : null;
    return { rfq, draftInvitees, suppliers, invitations, comparison: { columns, reviewed, discussion } };
  });
}

export interface SupplierCase {
  c: CaseView; buyer: string; rfq: RfqView; invitation: { id: string; version: number; status: string }; quote: QuoteView | null;
  /** m4: 'open' or 'closed' when this person is an active participant of the case's room; else null. */
  room: string | null;
  perms: string[]; state: { rfqOpen: boolean; beforeDeadline: boolean; beforeDecideBy: boolean; quoteStatus: string | null; quoteValid: boolean };
}

async function supplierBuild(tx: Tx, actor: Actor, row: any, k: Clock): Promise<SupplierCase | null> {
  const caseId = row.case_id as string;
  const asg = (await tx.query(`SELECT permissions FROM case_assignments WHERE case_id = $1 AND user_id = $2 AND status = 'active'`, [caseId, actor.userId]))[0];
  const inv = (await tx.query('SELECT id, version, status FROM invitations WHERE case_id = $1 AND supplier_org_id = $2', [caseId, actor.orgId]))[0];
  const rfq = await rfqOf(tx, caseId, k);
  if (!asg || !inv || !rfq) return null;
  const quote = (await quotesOf(tx, caseId, k))[0] ?? null;
  const open = rfq.status === 'open';
  const room = ((await tx.query('SELECT status FROM rooms WHERE case_id = $1', [caseId]))[0]?.status as string | undefined) ?? null;
  let status: string; let responsible = '—'; let nextAction = 'none';
  if (rfq.status === 'expired' && (!quote || quote.status !== 'expired')) status = 'Request expired';
  else if (rfq.status === 'cancelled') status = 'Request cancelled';
  else if (quote?.status === 'expired') status = 'Quote expired';
  else if (quote?.status === 'withdrawn') status = 'Quote withdrawn';
  else if (quote?.status === 'selected') {
    // m4: the selected supplier. The room is readable only by its active participants.
    status = row.case_closed ? 'Closed' : 'Discussion open';
    if (room === 'open') { responsible = `${row.buyer_person} (buyer) and ${actor.short} (you)`; nextAction = 'Discuss; close with a reason'; }
  } else if (quote?.status === 'not_selected') status = 'Not selected';
  else if (quote?.status === 'correction_requested' && open) { status = 'Correction requested'; responsible = `${actor.short} (you)`; nextAction = rfq.beforeDecideBy ? 'Submit revised quote' : 'none'; }
  else if (quote) { status = 'Quote under review'; responsible = `${row.buyer_person} (buyer)`; nextAction = 'Waiting for the buyer'; }
  else if (open && rfq.beforeDeadline) { status = 'Invited to quote'; responsible = `${actor.short} (you)`; nextAction = 'Submit your quote'; }
  else status = open ? 'Quote deadline passed' : 'Request closed';
  const live = open && (status === 'Invited to quote' || status === 'Quote under review' || status === 'Correction requested');
  const c: CaseView = {
    id: caseId, status, responsible, nextAction, deadline: live ? (rfq.beforeDeadline && status !== 'Correction requested' ? rfq.quoteDeadlineAt : rfq.decideByAt) : null,
    version: inv.version, gaps: quote && LIVE.includes(quote.status) ? quote.openGaps.length : 0, createdAt: isoOf(row.created_at),
    buyerOrg: `${row.buyer_name} (${row.buyer_letter})`,
  };
  return { c, buyer: c.buyerOrg!, rfq, invitation: { id: inv.id, version: inv.version, status: inv.status }, quote, room, perms: asg.permissions,
    state: { rfqOpen: open, beforeDeadline: rfq.beforeDeadline, beforeDecideBy: rfq.beforeDecideBy, quoteStatus: quote?.status ?? null, quoteValid: quote?.valid ?? false } };
}

/** A supplier's own slice of one case, or null (hidden: not invited, invitation revoked, assignment ended). */
export async function supplierCase(db: Db, actor: Actor, caseId: string): Promise<SupplierCase | null> {
  return asReader(db, scope(actor), async (tx) => {
    const row = (await tx.query('SELECT case_id, created_at, buyer_name, buyer_letter, buyer_person, case_closed FROM supplier_cases WHERE case_id = $1', [caseId]))[0];
    return row ? supplierBuild(tx, actor, row, await clock(tx)) : null;
  });
}

export async function supplierCases(db: Db, actor: Actor): Promise<CaseView[]> {
  return asReader(db, scope(actor), async (tx) => {
    const k = await clock(tx);
    const rows = await tx.query('SELECT case_id, created_at, buyer_name, buyer_letter, buyer_person, case_closed FROM supplier_cases ORDER BY case_id');
    const out: CaseView[] = [];
    for (const row of rows) { const s = await supplierBuild(tx, actor, row, k); if (s) out.push(s.c); }
    return out;
  });
}

/** One quote, revision or gap by id, only if the reader's policies show it (else null → 404). */
export async function quoteById(db: Db, actor: Actor, id: string): Promise<QuoteView | null> {
  return asReader(db, scope(actor), async (tx) => {
    const q = (await tx.query('SELECT id, case_id FROM quotes WHERE id = $1', [id]))[0];
    return q ? (await quotesOf(tx, q.case_id, await clock(tx))).find((x) => x.id === id) ?? null : null;
  });
}
export async function revisionById(db: Db, actor: Actor, id: string): Promise<RevisionView | null> {
  return asReader(db, scope(actor), async (tx) => {
    const r = (await tx.query('SELECT id, case_id FROM quote_revisions WHERE id = $1', [id]))[0];
    if (!r) return null;
    for (const q of await quotesOf(tx, r.case_id, await clock(tx))) { const hit = q.revisions.find((x) => x.id === id); if (hit) return hit; }
    return null;
  });
}
export async function gapById(db: Db, actor: Actor, id: string): Promise<(GapView & { revisionId: string; quoteId: string }) | null> {
  return asReader(db, scope(actor), async (tx) => {
    const g = (await tx.query('SELECT id, field, status, revision_id, quote_id FROM gaps WHERE id = $1', [id]))[0];
    return g ? { id: g.id, field: g.field, status: g.status, revisionId: g.revision_id, quoteId: g.quote_id } : null;
  });
}

/** Operator: trading organizations and their status (metadata only). */
export async function towerOrgs(db: Db): Promise<Array<{ id: string; letter: string; name: string; status: string }>> {
  return asReader(db, { role: 'operator' }, async (tx) => (await tx.query(
    `SELECT id, letter, name, status FROM org_metadata WHERE kind = 'trading' ORDER BY letter`)).map((o: any) => ({ id: o.id, letter: o.letter, name: o.name, status: o.status })));
}

/** m3: one comparison snapshot by id, for the buyer only (RLS); else null → 404. */
export async function snapshotById(db: Db, actor: Actor, id: string) {
  return asReader(db, scope(actor), async (tx) => {
    const r = (await tx.query('SELECT id, case_id, seq, revision_ids, figures, hash, created_at FROM comparison_snapshots WHERE id = $1', [id]))[0];
    if (!r) return null;
    const live = await liveSet(tx, r.case_id);
    return { id: r.id, caseId: r.case_id, label: `S-${r.seq}`, revisionIds: r.revision_ids, figures: r.figures, at: label(await clock(tx), r.created_at), current: r.hash === live.hash };
  });
}
