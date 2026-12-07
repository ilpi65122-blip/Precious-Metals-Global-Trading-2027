// m4 engine actions: open the discussion (one private room per request) and the room's own actions.
// Called only from workflow.apply (through performM2), in the action's transaction.
// Design review 3.3 (gates), 4.2 (room states), 4.3 (the "Open discussion" transaction).
// Opening a discussion does not accept a quote, place an order or move funds: nothing here does, or could.
import type { Tx } from '../db/db.js';
import type { Actor } from './actor.js';
import { EngineError } from './errors.js';
import { bad, clock, conflict, reason, LIVE, UUID, type Change, type Extra } from './m2.js';
import { liveSet } from './m3.js';
import { NEXT_ACTION_DISCUSS } from './transitions.js';

const GAP_LABEL: Record<string, string> = { freight: 'Freight', insurance: 'Insurance', tax: 'Tax status' };

function demoLabel(epoch: Date, at: Date): string {
  const mins = Math.floor((at.getTime() - epoch.getTime()) / 60000);
  const day = Math.floor(mins / 1440); const m = mins - day * 1440;
  return `D${day} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function body(v: unknown, name: string, max: number): string {
  if (typeof v !== 'string' || v.trim() === '') throw bad(`${name} is required`);
  const t = v.trim();
  if (t.length > max) throw bad(`${name} is longer than ${max} characters`);
  return t;
}

export async function openRoom(tx: Tx, c: any, actor: Actor, payload: Record<string, unknown>): Promise<Change> {
  // G-Uniqueness: one room per request.
  if ((await tx.query('SELECT 1 FROM rooms WHERE case_id = $1', [c.id]))[0]) throw conflict('Another quote is already selected');
  const id = payload.revisionId;
  if (typeof id !== 'string' || !UUID.test(id)) throw bad('revisionId is required');
  const sid = payload.snapshotId;
  if (typeof sid !== 'string' || !UUID.test(sid)) throw bad('snapshotId is required: mark the comparison as reviewed first');
  const rawAck = payload.acknowledgedGaps === undefined || payload.acknowledgedGaps === null ? [] : payload.acknowledgedGaps;
  if (!Array.isArray(rawAck) || rawAck.some((x) => typeof x !== 'string' || !UUID.test(x))) throw bad('acknowledgedGaps must be a list of gap ids');
  const ack = new Set((rawAck as string[]).map((x) => x.toLowerCase()));

  const rev = (await tx.query('SELECT id, quote_id, revision_no, supplier_org_id, valid_until, submitted_by FROM quote_revisions WHERE id = $1 AND case_id = $2', [id, c.id]))[0];
  if (!rev) throw new EngineError('not_found');
  const q = (await tx.query(
    `SELECT q.*, i.status AS inv_status, o.status AS org_status FROM quotes q
       JOIN invitations i ON i.id = q.invitation_id JOIN organizations o ON o.id = q.supplier_org_id WHERE q.id = $1 FOR UPDATE OF q`, [rev.quote_id]))[0];
  const rfq = (await tx.query('SELECT id, number, decide_by FROM rfqs WHERE case_id = $1', [c.id]))[0];
  const { now, epoch } = await clock(tx);
  // G-Eligibility, G-Window, G-Current, G-Validity: each with its exact blocked reason.
  if (q.inv_status === 'revoked') throw conflict('Invitation revoked');
  if (q.org_status !== 'approved') throw conflict('Supplier organization not active');
  if (now >= new Date(rfq.decide_by)) throw conflict('Decide-by passed');
  if (rev.revision_no !== q.current_revision_no) throw conflict(`Replaced by r${q.current_revision_no}`);
  if (q.status === 'correction_requested') throw conflict('Returned for correction');
  if (q.status === 'withdrawn') throw conflict('Withdrawn by the supplier');
  if (q.status === 'expired' || new Date(rev.valid_until) <= now) throw conflict(`Validity ended at ${demoLabel(epoch, new Date(rev.valid_until))}`);
  if (q.status !== 'under_review') throw conflict('This quote cannot be selected');
  // G-Freshness: what the buyer reviewed is exactly what is live now.
  const snap = (await tx.query('SELECT id, seq, hash FROM comparison_snapshots WHERE id = $1 AND case_id = $2', [sid, c.id]))[0];
  if (!snap) throw new EngineError('not_found');
  const live = await liveSet(tx, c.id);
  if (snap.hash !== live.hash) throw conflict('A quote changed since you reviewed it');
  // G-Acknowledge: every open gap of the revision is ticked (decision D-2); nothing else may be in the list.
  const gaps = await tx.query(
    `SELECT id, field FROM gaps WHERE revision_id = $1 AND status = 'open' ORDER BY CASE field WHEN 'freight' THEN 1 WHEN 'insurance' THEN 2 ELSE 3 END`, [rev.id]);
  const open = new Set(gaps.map((g: any) => g.id as string));
  if ([...ack].some((x) => !open.has(x))) throw bad('acknowledgedGaps holds an id that is not an open gap of this revision');
  const missing = gaps.filter((g: any) => !ack.has(g.id)).length;
  if (missing > 0) throw bad(`Acknowledge ${missing} open ${missing === 1 ? 'gap' : 'gaps'} to continue`);
  // Participants are people: the buyer who opens it, and the supplier's person who submitted the revision
  // (or, if that person has left, another person of that organization who is still assigned to the case).
  const sup = (await tx.query(
    `SELECT a.user_id FROM case_assignments a JOIN memberships m ON m.user_id = a.user_id AND m.org_id = a.org_id
      WHERE a.case_id = $1 AND a.org_id = $2 AND a.status = 'active' AND m.status = 'active'
      ORDER BY (a.user_id = $3) DESC, a.created_at, a.user_id LIMIT 1`, [c.id, q.supplier_org_id, rev.submitted_by]))[0];
  if (!sup) throw conflict('The supplier has no active person on this case');

  const version = c.version + 1;
  const room = (await tx.query(
    `INSERT INTO rooms (id, case_id, rfq_id, quote_id, selected_revision_id, snapshot_id, buyer_org_id, supplier_org_id, status, case_version, opened_at, opened_by)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, 'open', $8, now_demo(), $9) RETURNING id`,
    [c.id, rfq.id, q.id, rev.id, snap.id, c.buyer_org_id, q.supplier_org_id, version, actor.userId]))[0];
  await tx.query(
    `INSERT INTO room_participants (room_id, case_id, user_id, org_id, status, added_at) VALUES ($1, $2, $3, $4, 'active', now_demo()), ($1, $2, $5, $6, 'active', now_demo())`,
    [room.id, c.id, actor.userId, actor.orgId, sup.user_id, q.supplier_org_id]);
  const extras: Extra[] = [];
  let seq = 0;
  for (const g of gaps) {
    seq += 1;
    await tx.query(
      `INSERT INTO room_agenda_items (id, room_id, case_id, seq, body, source, gap_id, status, added_at, added_by)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, 'gap', $5, 'open', now_demo(), $6)`,
      [room.id, c.id, seq, `${GAP_LABEL[g.field]} not stated in r${rev.revision_no} (acknowledged gap)`, g.id, actor.userId]);
    await tx.query(`UPDATE gaps SET status = 'acknowledged_into_room' WHERE id = $1`, [g.id]);
    extras.push({ action: 'gap.acknowledge', caseId: c.id, caseVersion: version, targetType: 'gap', targetId: g.id, before: { status: 'open' },
      after: { status: 'acknowledged_into_room', field: g.field }, outbox: 'gap.acknowledged', supplierOrgId: q.supplier_org_id, outboxPayload: { field: g.field }, by: 'engine' });
  }
  await tx.query(`UPDATE quotes SET status = 'selected' WHERE id = $1`, [q.id]);
  const others = await tx.query(
    `UPDATE quotes SET status = 'not_selected', ended_at = now_demo() WHERE rfq_id = $1 AND id <> $2 AND status = ANY($3)
        AND invitation_id IN (SELECT id FROM invitations WHERE rfq_id = $1 AND status <> 'revoked') RETURNING id, supplier_org_id`, [rfq.id, q.id, LIVE]);
  for (const o of others) {
    // No winner and no price: the event says only that this supplier's quote was not selected.
    extras.push({ action: 'quote.not_select', caseId: c.id, caseVersion: version, targetType: 'quote', targetId: o.id, before: null,
      after: { status: 'not_selected' }, outbox: 'quote.not_selected', supplierOrgId: o.supplier_org_id, outboxPayload: {}, by: 'engine' });
  }
  await tx.query(`UPDATE invitations SET status = 'closed', version = version + 1 WHERE rfq_id = $1 AND status IN ('active', 'quoted')`, [rfq.id]);
  await tx.query(`UPDATE rfqs SET status = 'closed_selected', updated_at = now_demo() WHERE id = $1`, [rfq.id]);
  await tx.query(
    `UPDATE cases SET status = 'Discussion open', responsible_user_id = $2, next_action = $3, deadline = NULL, open_gaps = 0, version = $4,
            next_action_changed_at = now_demo() WHERE id = $1`, [c.id, c.created_by, NEXT_ACTION_DISCUSS, version]);
  return {
    caseId: c.id, caseVersion: version, targetType: 'room', targetId: room.id, targetVersion: version,
    before: { status: c.status, version: c.version },
    after: { status: 'Discussion open', version, revisionNo: rev.revision_no, snapshot: `S-${snap.seq}`, gapsAcknowledged: gaps.length, notSelected: others.length },
    reason: null, supplierOrgId: q.supplier_org_id, outboxPayload: { revisionNo: rev.revision_no }, extras,
    result: { caseId: c.id, status: 'Discussion open', roomId: room.id, quoteId: q.id, revisionId: rev.id, snapshotId: snap.id,
      agendaItems: gaps.length, notSelected: others.length },
  };
}

/** The room's own actions. The engine has already checked: active participant (else 404), case "Discussion open". */
export async function roomAction(tx: Tx, action: string, c: any, room: any, actor: Actor, payload: Record<string, unknown>): Promise<Change> {
  if (room.status !== 'open') throw conflict('The discussion is closed');
  const version = c.version + 1;
  const bump = async (extra = '') => {
    await tx.query(`UPDATE cases SET version = $2 ${extra} WHERE id = $1`, [c.id, version]);
  };
  const base = { caseId: c.id as string, caseVersion: version, targetVersion: version, roomId: room.id as string, reason: null as string | null };
  switch (action) {
    case 'room.message.post': {
      const text = body(payload.body, 'A message', 2000);
      const m = (await tx.query(
        `INSERT INTO room_messages (id, room_id, case_id, seq, author_user_id, author_org_id, body, posted_at)
         VALUES (gen_random_uuid(), $1, $2, (SELECT coalesce(max(seq), 0) + 1 FROM room_messages WHERE room_id = $1), $3, $4, $5, now_demo()) RETURNING id, seq`,
        [room.id, c.id, actor.userId, actor.orgId, text]))[0];
      await bump(); await tx.query('UPDATE rooms SET case_version = $2 WHERE id = $1', [room.id, version]);
      // The text stays in the room: the audit and the event carry only the number of the message.
      return { ...base, targetType: 'room_message', targetId: m.id, before: null, after: { seq: m.seq }, outboxPayload: { seq: m.seq },
        result: { caseId: c.id, roomId: room.id, messageId: m.id, seq: m.seq } };
    }
    case 'room.agenda.add': {
      const text = body(payload.body, 'An agenda item', 200);
      const a = (await tx.query(
        `INSERT INTO room_agenda_items (id, room_id, case_id, seq, body, source, status, added_at, added_by)
         VALUES (gen_random_uuid(), $1, $2, (SELECT coalesce(max(seq), 0) + 1 FROM room_agenda_items WHERE room_id = $1), $3, 'participant', 'open', now_demo(), $4) RETURNING id, seq`,
        [room.id, c.id, text, actor.userId]))[0];
      await bump(); await tx.query('UPDATE rooms SET case_version = $2 WHERE id = $1', [room.id, version]);
      return { ...base, targetType: 'room_agenda_item', targetId: a.id, before: null, after: { seq: a.seq, status: 'open' }, outboxPayload: { seq: a.seq },
        result: { caseId: c.id, roomId: room.id, agendaItemId: a.id, seq: a.seq } };
    }
    case 'room.agenda.resolve': {
      const id = payload.agendaItemId;
      if (typeof id !== 'string' || !UUID.test(id)) throw bad('agendaItemId is required');
      const a = (await tx.query('SELECT id, seq, status FROM room_agenda_items WHERE id = $1 AND room_id = $2 FOR UPDATE', [id, room.id]))[0];
      if (!a) throw new EngineError('not_found');
      if (a.status === 'resolved') throw conflict('This agenda item is already resolved');
      await tx.query(`UPDATE room_agenda_items SET status = 'resolved', resolved_at = now_demo(), resolved_by = $2 WHERE id = $1`, [a.id, actor.userId]);
      await bump(); await tx.query('UPDATE rooms SET case_version = $2 WHERE id = $1', [room.id, version]);
      return { ...base, targetType: 'room_agenda_item', targetId: a.id, before: { status: 'open' }, after: { seq: a.seq, status: 'resolved' }, outboxPayload: { seq: a.seq },
        result: { caseId: c.id, roomId: room.id, agendaItemId: a.id, status: 'resolved' } };
    }
    case 'room.note.add': {
      const text = body(payload.body, 'A note', 2000);
      const n = (await tx.query(
        `INSERT INTO room_notes (id, room_id, case_id, org_id, author_user_id, body, created_at) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now_demo()) RETURNING id`,
        [room.id, c.id, actor.orgId, actor.userId, text]))[0];
      await bump(); await tx.query('UPDATE rooms SET case_version = $2 WHERE id = $1', [room.id, version]);
      // A private note is for the author's organization: its event names that organization, so the other side never sees it.
      return { ...base, targetType: 'room_note', targetId: n.id, before: null, after: {}, outboxPayload: {},
        privateOrgId: actor.orgId,
        result: { caseId: c.id, roomId: room.id, noteId: n.id } };
    }
    case 'room.participant.revoke': {
      const uid = payload.userId;
      if (typeof uid !== 'string' || !UUID.test(uid)) throw bad('userId is required');
      const p = (await tx.query('SELECT user_id, org_id, status FROM room_participants WHERE room_id = $1 AND user_id = $2 FOR UPDATE', [room.id, uid]))[0];
      if (!p) throw new EngineError('not_found');
      if (p.user_id === actor.userId) throw bad('You cannot revoke yourself');
      if (p.status === 'revoked') throw conflict('This participant is already revoked');
      const why = reason(payload.reason, true)!;
      await tx.query(
        `UPDATE room_participants SET status = 'revoked', revoked_at = now_demo(), revoked_by = $3, revoke_reason = $4 WHERE room_id = $1 AND user_id = $2`,
        [room.id, p.user_id, actor.userId, why]);
      await bump(); await tx.query('UPDATE rooms SET case_version = $2 WHERE id = $1', [room.id, version]);
      return { ...base, reason: why, targetType: 'room_participant', targetId: p.user_id, before: { status: 'active' }, after: { status: 'revoked' }, outboxPayload: {},
        result: { caseId: c.id, roomId: room.id, userId: p.user_id, status: 'revoked' } };
    }
    case 'room.close': {
      const why = reason(payload.reason, true)!;
      await tx.query(`UPDATE rooms SET status = 'closed', closed_at = now_demo(), closed_by = $2, close_reason = $3, case_version = $4 WHERE id = $1`,
        [room.id, actor.userId, why, version]);
      await bump(`, status = 'Closed', responsible_user_id = NULL, next_action = NULL, next_action_changed_at = now_demo()`);
      return { ...base, reason: why, targetType: 'room', targetId: room.id, before: { status: 'open' }, after: { status: 'closed', caseStatus: 'Closed' }, outboxPayload: { status: 'Closed' },
        result: { caseId: c.id, roomId: room.id, status: 'Closed' } };
    }
    default: throw new EngineError('invalid_input', `Unknown action "${action}"`);
  }
}
