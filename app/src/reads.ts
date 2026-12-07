// Read side: every query here runs under RLS (role pmgt_app or pmgt_operator). No writes.
import { asReader, type Db } from './db/db.js';
import type { Actor } from './engine/actor.js';

export interface ClockView { label: string; day: number; time: string; at: string; version: number; epoch: string }

export function clockLabel(epoch: Date, at: Date): { label: string; day: number; time: string } {
  const mins = Math.floor((at.getTime() - epoch.getTime()) / 60000);
  const day = Math.floor(mins / 1440);
  const m = mins - day * 1440;
  const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return { label: `D${day} ${time}`, day, time };
}

const scope = (a: Actor) => ({ role: 'app' as const, userId: a.userId, orgId: a.orgId });

export async function readClock(db: Db): Promise<ClockView> {
  // The clock is not tenant data; read it as the restricted operator role (it has SELECT on demo_clock only).
  const r = (await asReader(db, { role: 'operator' }, (tx) => tx.query('SELECT epoch, current_at, version FROM demo_clock WHERE id = 1')))[0];
  const epoch = new Date(r.epoch); const at = new Date(r.current_at);
  return { ...clockLabel(epoch, at), at: at.toISOString(), version: r.version, epoch: epoch.toISOString() };
}

export interface CaseView { id: string; status: string; responsible: string; nextAction: string; deadline: string | null; version: number; gaps: number; createdAt?: string; openedBy?: string; buyerOrg?: string }

const CASE_SELECT = `
  SELECT c.id, c.status, c.next_action, c.deadline, c.version, c.open_gaps,
         CASE WHEN c.status = 'Request issued' THEN 'Invited suppliers' WHEN c.status = 'Discussion open' THEN coalesce(room_responsible(c.id), '—')
              ELSE coalesce(u.short_name || ' (' || o.letter || ')', '—') END AS responsible,
         c.created_at, cb.display_name AS opened_by, bo.name || ' (' || bo.letter || ')' AS buyer_org
    FROM cases c
    LEFT JOIN users cb ON cb.id = c.created_by
    LEFT JOIN organizations bo ON bo.id = c.buyer_org_id
    LEFT JOIN users u ON u.id = c.responsible_user_id
    LEFT JOIN case_assignments ra ON ra.case_id = c.id AND ra.user_id = c.responsible_user_id
    LEFT JOIN organizations o ON o.id = ra.org_id`;

function toCase(r: any): CaseView {
  return { id: r.id, status: r.status, responsible: r.responsible, nextAction: r.next_action ?? 'none',
    deadline: r.deadline ? new Date(r.deadline).toISOString() : null, version: r.version, gaps: r.open_gaps,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined, openedBy: r.opened_by ?? undefined, buyerOrg: r.buyer_org ?? undefined };
}

export async function listCases(db: Db, actor: Actor): Promise<CaseView[]> {
  return asReader(db, scope(actor), async (tx) => (await tx.query(`${CASE_SELECT} ORDER BY c.id`)).map(toCase));
}

export async function getCase(db: Db, actor: Actor, id: string): Promise<{ c: CaseView; assignmentPerms: string[] } | null> {
  return asReader(db, scope(actor), async (tx) => {
    const r = (await tx.query(`${CASE_SELECT} WHERE c.id = $1`, [id]))[0];
    if (!r) return null;
    const a = (await tx.query(`SELECT permissions FROM case_assignments WHERE case_id = $1 AND user_id = $2 AND status = 'active'`, [id, actor.userId]))[0];
    if (!a) return null;
    return { c: toCase(r), assignmentPerms: a.permissions };
  });
}

export async function caseAudit(db: Db, actor: Actor, id: string) {
  return asReader(db, scope(actor), async (tx) => (await tx.query(
    `SELECT e.id, e.at, coalesce(u.short_name, '—') AS actor, coalesce(o.letter::text, '—') AS actor_org, e.action, e.case_version,
            e.result, e.status_code, e.reason_code
       FROM audit_events e LEFT JOIN users u ON u.id = e.actor_user_id LEFT JOIN organizations o ON o.id = e.actor_org_id
      WHERE e.case_id = $1 ORDER BY e.id`, [id])).map((r: any) => ({
    id: Number(r.id), at: new Date(r.at).toISOString(), actor: r.actor, actorOrg: r.actor_org, action: r.action,
    caseVersion: r.case_version, result: r.result, statusCode: r.status_code, reasonCode: r.reason_code,
  })));
}

export async function caseEvents(db: Db, actor: Actor, id: string) {
  return asReader(db, scope(actor), async (tx) => (await tx.query(
    `SELECT seq, type, case_id, case_version, created_at FROM outbox_events WHERE case_id = $1 ORDER BY seq`, [id])).map((r: any) => ({
    seq: Number(r.seq), type: r.type, caseId: r.case_id, caseVersion: r.case_version, createdAt: new Date(r.created_at).toISOString(),
  })));
}

export interface MemberView { membershipId: string; userId: string; name: string; title: string; status: string; version: number; revokeReason: string | null }

export async function orgMembers(db: Db, actor: Actor): Promise<MemberView[]> {
  return asReader(db, scope(actor), async (tx) => (await tx.query(
    `SELECT m.id, m.user_id, u.display_name, m.title, m.status, m.version, m.revoke_reason
       FROM memberships m JOIN users u ON u.id = m.user_id ORDER BY u.sort_order`)).map((r: any) => ({
    membershipId: r.id, userId: r.user_id, name: r.display_name, title: r.title, status: r.status, version: r.version, revokeReason: r.revoke_reason,
  })));
}

export async function towerCases(db: Db) {
  return asReader(db, { role: 'operator' }, async (tx) => (await tx.query(
    `SELECT case_id, status, responsible, deadline, open_gaps, version, stalled FROM case_metadata ORDER BY case_id`)).map((r: any) => ({
    caseId: r.case_id, status: r.status, responsible: r.responsible, deadline: r.deadline ? new Date(r.deadline).toISOString() : null,
    gaps: r.open_gaps, version: r.version, stalled: r.stalled,
  })));
}

export async function towerAudit(db: Db) {
  return asReader(db, { role: 'operator' }, async (tx) => {
    const events = (await tx.query(`SELECT id, at, actor, actor_org, action, case_id, result FROM audit_metadata ORDER BY id DESC LIMIT 200`)).map((r: any) => ({
      id: Number(r.id), at: new Date(r.at).toISOString(), actor: r.actor, actorOrg: r.actor_org, action: r.action, caseId: r.case_id, result: r.result,
    }));
    const deniedCount = (await tx.query(`SELECT count(*)::int AS n FROM audit_metadata WHERE result = 'denied'`))[0].n as number;
    return { deniedCount, events };
  });
}

export async function signInList(db: Db) {
  // Public persona list (synthetic names only). Read as the database owner: no tenant data.
  return db.tx((tx) => tx.query(
    `SELECT u.persona_key, u.display_name, o.name AS org_name, o.letter, m.title, m.status
       FROM users u JOIN memberships m ON m.user_id = u.id JOIN organizations o ON o.id = m.org_id ORDER BY u.sort_order`));
}
