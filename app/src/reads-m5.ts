// m5 read side: JARVIS tasks, drafts, the queue and notification previews. Every query runs under RLS as the
// signed-in person: a task is readable only by the person it was written for, a draft only by its named reviewer
// (migration 006). "Out of date" and "superseded" are computed here from the live data, never stored. Nothing writes.
import { asReader, type Db, type Tx } from './db/db.js';
import type { Actor } from './engine/actor.js';
import { clockLabel } from './reads.js';
import { liveSet } from './engine/m3.js';

const scope = (a: Actor) => ({ role: 'app' as const, userId: a.userId, orgId: a.orgId });

export interface JarvisDraft { id: string; to: string; cite: string; body: string; status: 'pending' | 'superseded' | 'approved' | 'rejected' | 'blocked'; finalBody: string | null; decidedAt: string | null }
export interface JarvisTask {
  id: string; kind: string; agent: string; title: string; status: 'current' | 'out of date' | 'closed';
  lines: Array<{ text: string; cites: string[] }>; at: string; drafts: JarvisDraft[];
}
export interface JarvisCase {
  side: 'buyer' | 'supplier'; jarvis: 'online' | 'offline' | 'paused';
  /** Buyer only: the reviewed comparison that can be explained now, and whether it was asked and answered. */
  ask: { snapshotId: string; label: string; asked: string | null; answered: boolean } | null;
  tasks: JarvisTask[];
}

const TITLE: Record<string, string> = { comparison_explanation: 'Comparison explanation', revision_comparison: 'Revision comparison', completeness_check: 'Completeness check', deadline_watch: 'Deadline watch' };

async function tasksOf(tx: Tx, caseId: string, side: 'buyer' | 'supplier'): Promise<JarvisTask[]> {
  const k = (await tx.query('SELECT epoch FROM demo_clock WHERE id = 1'))[0];
  const lab = (v: unknown) => clockLabel(new Date(k.epoch), new Date(v as string)).label;
  const rfq = (await tx.query('SELECT status FROM rfqs WHERE case_id = $1', [caseId]))[0];
  const open = rfq?.status === 'open';
  const live = await liveSet(tx, caseId);
  const rows = await tx.query(
    `SELECT t.id, t.kind, t.agent, t.lines, t.created_at, s.seq, s.hash, r.revision_no, q.status AS q_status, q.current_revision_no, o.letter
       FROM jarvis_tasks t LEFT JOIN comparison_snapshots s ON s.id = t.snapshot_id LEFT JOIN quote_revisions r ON r.id = t.revision_id
       LEFT JOIN quotes q ON q.id = r.quote_id LEFT JOIN organizations o ON o.id = r.supplier_org_id
      WHERE t.case_id = $1 ORDER BY t.created_at DESC, t.event_seq DESC, t.kind`, [caseId]);
  const drafts = await tx.query(
    `SELECT d.id, d.task_id, d.body, d.status, d.final_body, d.decided_at, u.short_name, o.letter, r.revision_no, q.status AS q_status, q.current_revision_no
       FROM jarvis_drafts d JOIN users u ON u.id = d.audience_user_id JOIN organizations o ON o.id = d.audience_org_id
       JOIN quote_revisions r ON r.id = d.revision_id JOIN quotes q ON q.id = r.quote_id WHERE d.case_id = $1 ORDER BY o.letter`, [caseId]);
  return rows.map((t: any): JarvisTask => {
    const revLive = t.revision_no !== null && t.revision_no === t.current_revision_no && (t.q_status === 'under_review' || t.q_status === 'correction_requested');
    const status = !open ? 'closed' : t.kind === 'comparison_explanation' ? (t.hash === live.hash ? 'current' : 'out of date')
      : t.kind === 'deadline_watch' ? 'current' : revLive ? 'current' : 'out of date';
    const source = t.kind === 'comparison_explanation' ? `source: snapshot S-${t.seq}`
      : t.kind === 'revision_comparison' ? `${t.letter} r${t.revision_no - 1} → r${t.revision_no}`
      : t.kind === 'completeness_check' ? (side === 'supplier' ? `your r${t.revision_no}` : `${t.letter} r${t.revision_no}`) : 'the request';
    return {
      id: t.id, kind: t.kind, agent: t.agent, title: `${TITLE[t.kind]} · ${source}`, status, lines: t.lines, at: lab(t.created_at),
      drafts: drafts.filter((d: any) => d.task_id === t.id).map((d: any): JarvisDraft => ({
        id: d.id, to: `${d.short_name} (${d.letter})`, cite: `${d.letter} r${d.revision_no}`, body: d.body, finalBody: d.final_body, decidedAt: d.decided_at ? lab(d.decided_at) : null,
        status: d.status !== 'pending' ? d.status : (open && d.revision_no === d.current_revision_no && d.q_status === 'under_review') ? 'pending' : 'superseded',
      })),
    };
  });
}

/** JARVIS on one case, for a person who can see that case (call after the case read succeeded). */
export async function jarvisCase(db: Db, actor: Actor, caseId: string, side: 'buyer' | 'supplier'): Promise<JarvisCase> {
  return asReader(db, scope(actor), async (tx) => {
    const jarvis = (await tx.query('SELECT jarvis_status() AS s'))[0].s as JarvisCase['jarvis'];
    const tasks = await tasksOf(tx, caseId, side);
    let ask: JarvisCase['ask'] = null;
    if (side === 'buyer') {
      const live = await liveSet(tx, caseId);
      const k = (await tx.query('SELECT epoch FROM demo_clock WHERE id = 1'))[0];
      const snap = live.hash ? (await tx.query(
        `SELECT s.id, s.seq, q.requested_at, EXISTS (SELECT 1 FROM jarvis_tasks t WHERE t.snapshot_id = s.id) AS answered
           FROM comparison_snapshots s LEFT JOIN jarvis_requests q ON q.snapshot_id = s.id WHERE s.case_id = $1 AND s.hash = $2`, [caseId, live.hash]))[0] : null;
      if (snap) ask = { snapshotId: snap.id, label: `S-${snap.seq}`, asked: snap.requested_at ? clockLabel(new Date(k.epoch), new Date(snap.requested_at)).label : null, answered: snap.answered };
    }
    return { side, jarvis, ask, tasks };
  });
}

/** One task by id, only for the person it was written for (else null → 404). */
export async function taskById(db: Db, actor: Actor, id: string): Promise<JarvisTask | null> {
  return asReader(db, scope(actor), async (tx) => {
    const t = (await tx.query('SELECT id, case_id FROM jarvis_tasks WHERE id = $1', [id]))[0];
    if (!t) return null;
    const buyer = (await tx.query('SELECT app_is_buyer($1) AS b', [t.case_id]))[0].b as boolean;
    return (await tasksOf(tx, t.case_id, buyer ? 'buyer' : 'supplier')).find((x) => x.id === id) ?? null;
  });
}

export interface JarvisQueue { jarvis: string; total: number; parts: string; previews: Array<{ id: string; caseId: string; body: string; at: string }> }

/** The desk line "JARVIS queue: 2 for you (…)" and the person's notification previews. */
export async function deskJarvis(db: Db, actor: Actor): Promise<JarvisQueue> {
  return asReader(db, scope(actor), async (tx) => {
    const jarvis = (await tx.query('SELECT jarvis_status() AS s'))[0].s as string;
    const cases = await tx.query(`SELECT DISTINCT t.case_id, app_is_buyer(t.case_id) AS buyer FROM jarvis_tasks t ORDER BY t.case_id`);
    const n: Record<string, number> = {};
    for (const c of cases) for (const t of await tasksOf(tx, c.case_id, c.buyer ? 'buyer' : 'supplier')) {
      if (t.status === 'current' && t.kind !== 'deadline_watch') n[t.kind] = (n[t.kind] ?? 0) + 1;
      n.draft = (n.draft ?? 0) + t.drafts.filter((d) => d.status === 'pending').length;
    }
    const word = (k: string, one: string, many: string) => (n[k] ? [`${n[k]} ${n[k] === 1 ? one : many}`] : []);
    const parts = [...word('comparison_explanation', 'explanation', 'explanations'), ...word('revision_comparison', 'revision comparison', 'revision comparisons'),
      ...word('completeness_check', 'completeness check', 'completeness checks'), ...word('draft', 'correction draft', 'correction drafts')];
    const k = (await tx.query('SELECT epoch FROM demo_clock WHERE id = 1'))[0];
    const previews = (await tx.query('SELECT id, case_id, body, created_at FROM notification_previews ORDER BY created_at DESC, id LIMIT 20'))
      .map((p: any) => ({ id: p.id as string, caseId: p.case_id as string, body: p.body as string, at: clockLabel(new Date(k.epoch), new Date(p.created_at)).label }));
    return { jarvis, total: Object.values(n).reduce((a, b) => a + b, 0), parts: parts.join(', '), previews };
  });
}

export interface JarvisHealth { state: string; eventsBehind: number; draftsPending: number; refused: number; tasks: number }

/** Operator: counts only (view jarvis_health). No text, no names. */
export async function towerJarvis(db: Db): Promise<JarvisHealth> {
  return asReader(db, { role: 'operator' }, async (tx) => {
    const h = (await tx.query('SELECT events_behind, drafts_pending, refused, tasks_total, jarvis_status() AS state FROM jarvis_health'))[0];
    return { state: h.state, eventsBehind: h.events_behind, draftsPending: h.drafts_pending, refused: h.refused, tasks: h.tasks_total };
  });
}
