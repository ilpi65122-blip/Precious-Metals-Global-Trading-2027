// m3 engine actions: the comparison snapshot and the correction request. Called only from workflow.apply
// (through performM2), in the action's transaction. Design review 3.3 (G-Current, G-Freshness), 4.2, 4.3.
import { createHash } from 'node:crypto';
import type { Tx } from '../db/db.js';
import type { Actor } from './actor.js';
import { EngineError } from './errors.js';
import { bad, clock, conflict, reason, recompute, LIVE, UUID, type Change } from './m2.js';

/** The live revision set of a case: the current revision of every live quote whose invitation is not revoked. */
export async function liveSet(tx: { query: Tx['query'] }, caseId: string): Promise<{ ids: string[]; hash: string | null }> {
  const rows = await tx.query(
    `SELECT r.id FROM quotes q JOIN invitations i ON i.id = q.invitation_id
       JOIN quote_revisions r ON r.quote_id = q.id AND r.revision_no = q.current_revision_no
      WHERE q.case_id = $1 AND q.status = ANY($2) AND i.status <> 'revoked' ORDER BY r.id`, [caseId, LIVE]);
  const ids = rows.map((r: any) => r.id as string);
  return { ids, hash: ids.length ? setHash(ids) : null };
}
export const setHash = (ids: string[]) => createHash('sha256').update([...ids].sort().join(',')).digest('hex');

export async function snapshot(tx: Tx, c: any, actor: Actor): Promise<Change> {
  const { ids, hash } = await liveSet(tx, c.id);
  if (!hash) throw conflict('There is no quote to compare');
  let snap = (await tx.query('SELECT id, seq FROM comparison_snapshots WHERE case_id = $1 AND hash = $2', [c.id, hash]))[0];
  const created = !snap;
  if (!snap) {
    // Figures are copied as text from the numeric columns: what the buyer saw, kept as it was.
    snap = (await tx.query(
      `INSERT INTO comparison_snapshots (id, case_id, rfq_id, seq, revision_ids, figures, hash, created_at, created_by)
       SELECT gen_random_uuid(), $1, (SELECT id FROM rfqs WHERE case_id = $1),
              (SELECT coalesce(max(seq), 0) + 1 FROM comparison_snapshots WHERE case_id = $1), $2::uuid[],
              (SELECT jsonb_agg(jsonb_build_object(
                 'revisionId', r.id, 'supplierOrgId', r.supplier_org_id, 'revisionNo', r.revision_no, 'currency', r.currency, 'priceBasis', r.price_basis,
                 'unitPrice', r.unit_price::text, 'goodsTotal', r.goods_total::text, 'freight', r.freight::text, 'insurance', r.insurance,
                 'taxStatus', r.tax_status, 'validUntil', r.valid_until,
                 'knownTotal', CASE WHEN r.freight IS NOT NULL AND r.insurance IS NOT NULL AND r.tax_status IS NOT NULL THEN (r.goods_total + r.freight)::text END)
                 ORDER BY r.id) FROM quote_revisions r WHERE r.id = ANY($2::uuid[])),
              $3, now_demo(), $4 RETURNING id, seq`, [c.id, ids, hash, actor.userId]))[0];
  }
  const r = await recompute(tx, c);
  return {
    caseId: c.id, caseVersion: r.version, targetType: 'comparison_snapshot', targetId: snap.id, targetVersion: r.version,
    before: null, after: { snapshot: `S-${snap.seq}`, revisions: ids.length, created }, reason: null,
    outboxPayload: { snapshot: `S-${snap.seq}`, revisions: ids.length },
    result: { caseId: c.id, status: r.status, snapshotId: snap.id, label: `S-${snap.seq}`, revisionIds: ids, created },
  };
}

export async function requestCorrection(tx: Tx, c: any, actor: Actor, payload: Record<string, unknown>): Promise<Change> {
  const id = payload.revisionId;
  if (typeof id !== 'string' || !UUID.test(id)) throw bad('revisionId is required');
  const rev = (await tx.query('SELECT id, quote_id, revision_no, supplier_org_id, submitted_by FROM quote_revisions WHERE id = $1 AND case_id = $2', [id, c.id]))[0];
  if (!rev) throw new EngineError('not_found');
  const q = (await tx.query(
    `SELECT q.*, i.status AS inv_status, i.id AS inv_id, o.status AS org_status FROM quotes q
       JOIN invitations i ON i.id = q.invitation_id JOIN organizations o ON o.id = q.supplier_org_id WHERE q.id = $1 FOR UPDATE OF q`, [rev.quote_id]))[0];
  const rfq = (await tx.query('SELECT decide_by FROM rfqs WHERE case_id = $1', [c.id]))[0];
  const { now } = await clock(tx);
  // G-Eligibility, then G-Current with its exact blocked reasons.
  if (q.inv_status === 'revoked') throw conflict('Invitation revoked');
  if (q.org_status !== 'approved') throw conflict('Supplier organization not active');
  if (rev.revision_no !== q.current_revision_no) throw conflict(`Replaced by r${q.current_revision_no}`);
  if (q.status === 'correction_requested') throw conflict('Returned for correction');
  if (q.status === 'withdrawn') throw conflict('Withdrawn by the supplier');
  if (q.status === 'expired') throw conflict('Quote expired');
  if (q.status !== 'under_review') throw conflict('This quote cannot be returned');
  if (now >= new Date(rfq.decide_by)) throw conflict('Decide-by passed');
  const why = reason(payload.reason, true)!;
  const cr = (await tx.query(
    `INSERT INTO correction_requests (id, revision_id, quote_id, case_id, supplier_org_id, reason, requested_at, requested_by)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now_demo(), $6) RETURNING id`, [rev.id, q.id, c.id, q.supplier_org_id, why, actor.userId]))[0];
  await tx.query(`UPDATE quotes SET status = 'correction_requested' WHERE id = $1`, [q.id]);
  // m5: a local notification preview for the person who submitted the returned revision (reason only; nothing is sent).
  await tx.query(
    `INSERT INTO notification_previews (id, case_id, user_id, org_id, kind, body, created_at)
     SELECT gen_random_uuid(), $1, $2, $3, 'correction.requested', 'Correction requested on your quote for ' || f.number || '. The buyer''s reason: "' || $4 || '"', now_demo()
       FROM rfqs f WHERE f.case_id = $1`, [c.id, rev.submitted_by, q.supplier_org_id, why]);
  const inv = (await tx.query('UPDATE invitations SET version = version + 1 WHERE id = $1 RETURNING version', [q.inv_id]))[0];
  const r = await recompute(tx, c);
  return {
    caseId: c.id, caseVersion: r.version, targetType: 'correction_request', targetId: cr.id, targetVersion: r.version,
    before: { quoteStatus: 'under_review' }, after: { quoteStatus: 'correction_requested', revisionNo: rev.revision_no }, reason: why,
    supplierOrgId: q.supplier_org_id, outboxPayload: { revisionNo: rev.revision_no },
    result: { caseId: c.id, status: r.status, correctionId: cr.id, quoteId: q.id, revisionId: rev.id, quoteStatus: 'correction_requested', invitationVersion: inv.version },
  };
}
