// m4 read side: the discussion room. Every query runs under RLS as the signed-in person: a room row, its
// participants, agenda, thread and notes are readable only by an active participant (migration 005); private
// notes only inside the reader's own organization. Nothing here writes.
import { asReader, type Db } from './db/db.js';
import type { Actor } from './engine/actor.js';
import { clockLabel } from './reads.js';
import { trimPrice } from './reads-m2.js';

const scope = (a: Actor) => ({ role: 'app' as const, userId: a.userId, orgId: a.orgId });

export interface RoomView {
  id: string; caseId: string; status: 'open' | 'closed'; version: number; side: 'buyer' | 'supplier';
  buyer: string; supplier: string; rfqNumber: string; openedAt: string; closedAt: string | null; closedBy: string | null; closeReason: string | null;
  /** The buyer sees which snapshot she selected from; a supplier never sees a snapshot (it holds other quotes). */
  snapshot: string | null;
  selected: { revisionId: string; revisionNo: number; currency: string; priceBasis: string; unitPrice: string; goodsTotal: string; freight: string | null;
    insurance: string | null; taxStatus: string | null; knownTotal: string | null; validUntil: string };
  participants: Array<{ userId: string; name: string; status: string; you: boolean; canBeRevoked: boolean }>;
  agenda: Array<{ id: string; seq: number; body: string; source: string; status: string; addedBy: string; resolvedBy: string | null }>;
  messages: Array<{ id: string; seq: number; author: string; mine: boolean; body: string; at: string }>;
  /** Private notes of the reader's own organization only. */
  notes: Array<{ id: string; author: string; body: string; at: string }>;
  perms: string[];
}

/** The room of a case for an active participant, or null (hidden: no room, not a participant, revoked, case not visible). */
export async function roomView(db: Db, actor: Actor, caseId: string): Promise<RoomView | null> {
  return asReader(db, scope(actor), async (tx) => {
    const r = (await tx.query(
      `SELECT r.*, bo.name || ' (' || bo.letter || ')' AS buyer, so.name || ' (' || so.letter || ')' AS supplier, f.number AS rfq_number, cu.short_name AS closed_by_name
         FROM rooms r JOIN organizations bo ON bo.id = r.buyer_org_id JOIN organizations so ON so.id = r.supplier_org_id
         JOIN rfqs f ON f.id = r.rfq_id LEFT JOIN users cu ON cu.id = r.closed_by WHERE r.case_id = $1`, [caseId]))[0];
    if (!r) return null;
    const asg = (await tx.query(`SELECT permissions FROM case_assignments WHERE case_id = $1 AND user_id = $2 AND status = 'active'`, [caseId, actor.userId]))[0];
    if (!asg) return null;
    const k = (await tx.query('SELECT epoch FROM demo_clock WHERE id = 1'))[0];
    const epoch = new Date(k.epoch);
    const label = (v: unknown) => clockLabel(epoch, new Date(v as string)).label;
    const rev = (await tx.query(
      `SELECT id, revision_no, currency, price_basis, unit_price::text AS unit_price, goods_total::text AS goods_total, freight::text AS freight, insurance, tax_status, valid_until,
              CASE WHEN freight IS NOT NULL AND insurance IS NOT NULL AND tax_status IS NOT NULL THEN (goods_total + freight)::text END AS total
         FROM quote_revisions WHERE id = $1`, [r.selected_revision_id]))[0];
    if (!rev) return null;
    const side = actor.orgId === r.buyer_org_id ? 'buyer' as const : 'supplier' as const;
    const snap = (await tx.query('SELECT seq FROM comparison_snapshots WHERE id = $1', [r.snapshot_id]))[0];
    const who = `u.short_name || ' (' || o.letter || ')'`;
    const participants = (await tx.query(
      `SELECT p.user_id, ${who} AS name, room_participant_state(p.room_id, p.user_id) AS status FROM room_participants p JOIN users u ON u.id = p.user_id JOIN organizations o ON o.id = p.org_id
        WHERE p.room_id = $1 ORDER BY (p.org_id = $2) DESC, u.short_name`, [r.id, r.buyer_org_id]))
      .map((p: any) => ({ userId: p.user_id as string, name: p.name as string, status: p.status as string, you: p.user_id === actor.userId,
        canBeRevoked: p.status === 'active' && p.user_id !== actor.userId }));
    const agenda = (await tx.query(
      `SELECT a.id, a.seq, a.body, a.source, a.status, au.short_name AS added_by, ru.short_name AS resolved_by
         FROM room_agenda_items a JOIN users au ON au.id = a.added_by LEFT JOIN users ru ON ru.id = a.resolved_by WHERE a.room_id = $1 ORDER BY a.seq`, [r.id]))
      .map((a: any) => ({ id: a.id, seq: a.seq, body: a.body, source: a.source, status: a.status, addedBy: a.added_by, resolvedBy: a.resolved_by ?? null }));
    const messages = (await tx.query(
      `SELECT m.id, m.seq, ${who} AS author, m.author_user_id, m.body, m.posted_at FROM room_messages m JOIN users u ON u.id = m.author_user_id
         JOIN organizations o ON o.id = m.author_org_id WHERE m.room_id = $1 ORDER BY m.seq`, [r.id]))
      .map((m: any) => ({ id: m.id, seq: m.seq, author: m.author, mine: m.author_user_id === actor.userId, body: m.body, at: label(m.posted_at) }));
    const notes = (await tx.query(
      `SELECT n.id, u.short_name AS author, n.body, n.created_at FROM room_notes n JOIN users u ON u.id = n.author_user_id WHERE n.room_id = $1 ORDER BY n.created_at, n.id`, [r.id]))
      .map((n: any) => ({ id: n.id, author: n.author, body: n.body, at: label(n.created_at) }));
    return {
      id: r.id, caseId, status: r.status, version: r.case_version, side, buyer: r.buyer, supplier: r.supplier, rfqNumber: r.rfq_number,
      openedAt: label(r.opened_at), closedAt: r.closed_at ? label(r.closed_at) : null, closedBy: r.closed_by_name ?? null, closeReason: r.close_reason ?? null,
      snapshot: side === 'buyer' && snap ? `S-${snap.seq}` : null,
      selected: { revisionId: rev.id, revisionNo: rev.revision_no, currency: rev.currency, priceBasis: rev.price_basis, unitPrice: trimPrice(rev.unit_price), goodsTotal: rev.goods_total,
        freight: rev.freight, insurance: rev.insurance, taxStatus: rev.tax_status, knownTotal: rev.total, validUntil: label(rev.valid_until) },
      participants, agenda, messages, notes, perms: asg.permissions,
    };
  });
}
