// workflow.apply: the one way to change business data (design review 3.1, instruction "Working means" 2).
// One transaction: lock target → idempotency → visibility 404 → version 409 → permission 403 → state 409 →
// input 422 → change → recompute → version bump → audit → outbox → idempotency result → commit.
import { createHash } from 'node:crypto';
import type { Db, Tx } from '../db/db.js';
import { rebuildSchema } from '../db/migrate.js';
import { seed } from '../../seed/seed.js';
import { loadActor, isActive, type Actor } from './actor.js';
import { EngineError } from './errors.js';
import { ACTIONS, ROOM_PARTICIPANT, derive, hasPermission, type CaseStatus } from './transitions.js';
import { faults } from './faults.js';
import { performM2, sweep, type Change, type Extra } from './m2.js';

export interface Identity { userId: string; orgId: string }

export interface ApplyRequest {
  caseId?: string | null;
  action: string;
  actor: Identity;
  expectedVersion?: number | string | null;
  payload?: Record<string, unknown> | null;
  idempotencyKey?: string | null;
  /** Set by the sample-story loader: the audit event is marked `demo.sample`. */
  sample?: boolean;
}

export interface ApplyResult {
  ok: true;
  action: string;
  caseId: string | null;
  caseVersion: number | null;
  targetVersion: number | null;
  result: Record<string, unknown>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as any)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

function parseVersion(v: unknown): number {
  const n = typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) throw new EngineError('invalid_input', 'expectedVersion is required (a whole number, 1 or more)');
  return n;
}

function reasonText(v: unknown, required: boolean): string | null {
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) {
    if (required) throw new EngineError('invalid_input', 'A reason is required');
    return null;
  }
  if (typeof v !== 'string') throw new EngineError('invalid_input', 'The reason must be text');
  const t = v.trim();
  if (t.length > 500) throw new EngineError('invalid_input', 'The reason is longer than 500 characters');
  return t;
}

async function audit(tx: Tx, a: {
  actor: Identity; action: string; caseId: string | null; caseVersion: number | null; targetType: string | null;
  targetId: string | null; result: 'ok' | 'denied'; status: number; reasonCode: string | null; reasonText: string | null;
  before: unknown; after: unknown;
}) {
  await tx.query(
    `INSERT INTO audit_events (at, actor_user_id, actor_org_id, action, case_id, case_version, target_type, target_id,
                               result, status_code, reason_code, reason_text, before, after)
     VALUES (now_demo(), (SELECT id FROM users WHERE id = $1::uuid), (SELECT id FROM organizations WHERE id = $2::uuid),
             $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [a.actor.userId, a.actor.orgId, a.action, a.caseId, a.caseVersion, a.targetType, a.targetId, a.result, a.status,
     a.reasonCode, a.reasonText, a.before === undefined ? null : JSON.stringify(a.before),
     a.after === undefined ? null : JSON.stringify(a.after)]);
}

const SYSTEM: Identity = { userId: '00000000-0000-0000-0000-000000000000', orgId: '00000000-0000-0000-0000-000000000000' };

function safeIdentity(id: Identity): Identity {
  return { userId: UUID.test(id.userId) ? id.userId : '00000000-0000-0000-0000-000000000000', orgId: UUID.test(id.orgId) ? id.orgId : '00000000-0000-0000-0000-000000000000' };
}

export async function apply(db: Db, req: ApplyRequest): Promise<ApplyResult> {
  const def = ACTIONS[req.action];
  let deniedCase: string | null = null; // case id recorded on a denied event, only if the actor could see it
  let deniedTarget: { type: string | null; id: string | null } = { type: null, id: null };
  try {
    return await db.tx(async (tx) => {
      const actor = await loadActor(tx, safeIdentity(req.actor).userId, safeIdentity(req.actor).orgId);
      if (!isActive(actor)) throw new EngineError('not_found');
      if (!def || !def.viaEngine) throw new EngineError('invalid_input', `Unknown action "${String(req.action)}"`);
      const payload = (req.payload && typeof req.payload === 'object' && !Array.isArray(req.payload)) ? req.payload : {};
      const key = req.idempotencyKey ?? null;
      if (key !== null && (typeof key !== 'string' || key.length < 1 || key.length > 100)) {
        throw new EngineError('invalid_input', 'idempotencyKey must be 1 to 100 characters');
      }

      // 1. Lock the target row.
      let lockedCase: any = null;
      let assignmentPerms: string[] = [];
      let lockedMembership: any = null;
      let lockedClock: any = null;
      let lockedCounter: any = null;
      let lockedInvitation: any = null;
      let lockedOrg: any = null;
      let lockedRoom: any = null;
      let lockedJarvis: any = null;
      if (def.target === 'case') {
        const caseId = typeof req.caseId === 'string' ? req.caseId : '';
        deniedTarget = { type: 'case', id: caseId || null };
        lockedCase = (await tx.query('SELECT * FROM cases WHERE id = $1 FOR UPDATE', [caseId]))[0];
        const asg = lockedCase && (await tx.query(
          `SELECT permissions FROM case_assignments WHERE case_id = $1 AND user_id = $2 AND org_id = $3 AND status = 'active'
             AND (expires_at IS NULL OR expires_at > now_demo())`, [caseId, actor.userId, actor.orgId]))[0];
        if (!lockedCase || !asg) throw new EngineError('not_found');
        deniedCase = lockedCase.id;
        assignmentPerms = asg.permissions;
      } else if (def.target === 'invitation') {
        // A supplier's own invitation on a case: hidden (404) unless assigned and the invitation is not revoked.
        const caseId = typeof req.caseId === 'string' ? req.caseId : '';
        deniedTarget = { type: 'case', id: null };
        lockedCase = (await tx.query('SELECT * FROM cases WHERE id = $1 FOR UPDATE', [caseId]))[0];
        const asg = lockedCase && (await tx.query(
          `SELECT permissions FROM case_assignments WHERE case_id = $1 AND user_id = $2 AND org_id = $3 AND status = 'active'
             AND (expires_at IS NULL OR expires_at > now_demo())`, [caseId, actor.userId, actor.orgId]))[0];
        lockedInvitation = asg && (await tx.query(
          `SELECT * FROM invitations WHERE case_id = $1 AND supplier_org_id = $2 AND status <> 'revoked' FOR UPDATE`, [caseId, actor.orgId]))[0];
        if (!lockedCase || !asg || !lockedInvitation) throw new EngineError('not_found');
        deniedCase = lockedCase.id;
        deniedTarget = { type: 'invitation', id: lockedInvitation.id };
        assignmentPerms = asg.permissions;
      } else if (def.target === 'room') {
        // The case's room: hidden (404) unless the actor is assigned to the case and an active participant of the room.
        const caseId = typeof req.caseId === 'string' ? req.caseId : '';
        deniedTarget = { type: 'room', id: null };
        lockedCase = (await tx.query('SELECT * FROM cases WHERE id = $1 FOR UPDATE', [caseId]))[0];
        const asg = lockedCase && (await tx.query(
          `SELECT permissions FROM case_assignments WHERE case_id = $1 AND user_id = $2 AND org_id = $3 AND status = 'active'
             AND (expires_at IS NULL OR expires_at > now_demo())`, [caseId, actor.userId, actor.orgId]))[0];
        lockedRoom = asg && (await tx.query('SELECT * FROM rooms WHERE case_id = $1 FOR UPDATE', [caseId]))[0];
        const part = lockedRoom && (await tx.query(
          `SELECT 1 FROM room_participants WHERE room_id = $1 AND user_id = $2 AND org_id = $3 AND status = 'active'`, [lockedRoom.id, actor.userId, actor.orgId]))[0];
        if (!lockedCase || !asg || !lockedRoom || !part) throw new EngineError('not_found');
        deniedCase = lockedCase.id;
        deniedTarget = { type: 'room', id: lockedRoom.id };
        assignmentPerms = [...asg.permissions, ROOM_PARTICIPANT];
      } else if (def.target === 'org') {
        const oid = payload.orgId;
        deniedTarget = { type: 'organization', id: typeof oid === 'string' ? oid.slice(0, 100) : null };
        if (!hasPermission(actor, def)) throw new EngineError('forbidden');
        if (typeof oid !== 'string' || !UUID.test(oid)) throw new EngineError('invalid_input', 'orgId is required');
        lockedOrg = (await tx.query(`SELECT * FROM organizations WHERE id = $1 AND kind = 'trading' FOR UPDATE`, [oid]))[0];
        if (!lockedOrg) throw new EngineError('not_found');
      } else if (def.target === 'membership') {
        const mid = payload.membershipId;
        deniedTarget = { type: 'membership', id: typeof mid === 'string' ? mid.slice(0, 100) : null };
        if (typeof mid !== 'string' || !UUID.test(mid)) throw new EngineError('invalid_input', 'membershipId is required');
        lockedMembership = (await tx.query('SELECT * FROM memberships WHERE id = $1 FOR UPDATE', [mid]))[0];
        if (!lockedMembership || lockedMembership.org_id !== actor.orgId) throw new EngineError('not_found');
      } else if (def.target === 'clock') {
        deniedTarget = { type: 'demo_clock', id: '1' };
        lockedClock = (await tx.query('SELECT * FROM demo_clock WHERE id = 1 FOR UPDATE'))[0];
      } else if (def.target === 'jarvis') {
        deniedTarget = { type: 'jarvis', id: '1' };
        lockedJarvis = (await tx.query('SELECT * FROM jarvis_state WHERE id = 1 FOR UPDATE'))[0];
      } else if (def.target === 'counter') {
        deniedTarget = { type: 'case', id: null };
        lockedCounter = (await tx.query('SELECT * FROM case_counters WHERE year = 2027 FOR UPDATE'))[0];
      }

      // 2. Idempotency (after the lock, so two equal requests are serialized).
      const hash = createHash('sha256').update(canonical({ caseId: req.caseId ?? null, expectedVersion: req.expectedVersion ?? null, payload })).digest('hex');
      if (key !== null) {
        const prior = (await tx.query('SELECT payload_hash, result FROM idempotency_keys WHERE actor_user_id = $1 AND action = $2 AND key = $3',
          [actor.userId, def.name, key]))[0];
        if (prior) {
          if (prior.payload_hash !== hash) throw new EngineError('idempotency_conflict');
          return prior.result as ApplyResult;
        }
      }

      // 3. Version, permission, state, input.
      const currentVersion = lockedInvitation?.version ?? lockedCase?.version ?? lockedMembership?.version ?? lockedClock?.version ?? null;
      // G-Eligibility: nobody acts for an organization that is not active.
      if (actor.orgStatus !== 'approved') {
        throw new EngineError('invalid_state', actor.orgKind === 'trading' && def.target === 'invitation' ? 'Supplier organization not active' : 'Organization not active');
      }
      if (def.versioned) {
        const expected = parseVersion(req.expectedVersion);
        if (expected !== currentVersion) throw new EngineError('stale_version');
      }
      if (!hasPermission(actor, def, assignmentPerms)) throw new EngineError('forbidden');
      if (def.from) {
        const state = lockedJarvis ? (lockedJarvis.paused ? 'paused' : 'running') : lockedOrg?.status ?? lockedCase?.status ?? lockedMembership?.status;
        if (lockedJarvis && !def.from.includes(state)) throw new EngineError('invalid_state', state === 'paused' ? 'JARVIS is already paused' : 'JARVIS is not paused');
        if (!def.from.includes(state)) throw new EngineError('invalid_state', `Not possible: the ${def.target === 'org' ? 'organization' : def.target === 'room' ? 'case' : def.target} is ${state}`);
      }

      // 4. The change.
      const change = await perform(tx, def.name, actor, payload, { lockedCase, lockedMembership, lockedClock, lockedCounter, lockedInvitation, lockedOrg, lockedRoom, lockedJarvis });

      faults.hit('after_change_before_audit');
      await audit(tx, {
        actor: req.actor, action: def.name, caseId: change.caseId, caseVersion: change.caseVersion,
        targetType: change.targetType, targetId: change.targetId, result: 'ok', status: 200, reasonCode: req.sample ? 'demo.sample' : null,
        reasonText: change.reason, before: change.before, after: change.after,
      });
      faults.hit('after_change_before_outbox');
      await tx.query(
        `INSERT INTO outbox_events (type, case_id, case_version, target_id, payload, created_at, supplier_org_id, buyer_only, room_id, private_org_id) VALUES ($1, $2, $3, $4, $5, now_demo(), $6, $7, $8, $9)`,
        [change.outbox ?? def.outbox, change.caseId, change.caseVersion, change.targetId, JSON.stringify(change.outboxPayload), change.supplierOrgId ?? null, (change.buyerOnly ?? def.buyerOnly) === true, change.roomId ?? null, change.privateOrgId ?? null]);
      // Further events of the same transaction: the expiry sweep's (actor: the system, "demo clock") and those the engine
      // writes inside room.open (gap.acknowledged, quote.not_selected; actor: the buyer who opened the discussion).
      for (const x of change.extras ?? []) {
        await audit(tx, {
          actor: x.by === 'engine' ? req.actor : SYSTEM, action: x.action, caseId: x.caseId, caseVersion: x.caseVersion, targetType: x.targetType, targetId: x.targetId,
          result: 'ok', status: 200, reasonCode: x.by === 'engine' ? (x.reasonCode ?? 'engine.room_open') : 'system.demo_clock', reasonText: null, before: x.before, after: x.after,
        });
        await tx.query(
          `INSERT INTO outbox_events (type, case_id, case_version, target_id, payload, created_at, supplier_org_id) VALUES ($1, $2, $3, $4, $5, now_demo(), $6)`,
          [x.outbox, x.caseId, x.caseVersion, x.targetId, JSON.stringify(x.outboxPayload), x.supplierOrgId]);
      }

      const result: ApplyResult = {
        ok: true, action: def.name, caseId: change.caseId, caseVersion: change.caseVersion,
        targetVersion: change.targetVersion, result: change.result,
      };
      if (key !== null) {
        await tx.query(`INSERT INTO idempotency_keys (actor_user_id, action, key, payload_hash, status_code, result, created_at)
                        VALUES ($1, $2, $3, $4, 200, $5, now_demo())`, [actor.userId, def.name, key, hash, JSON.stringify(result)]);
      }
      return result;
    });
  } catch (e) {
    if (e instanceof EngineError) {
      await db.tx((tx) => audit(tx, {
        actor: safeIdentity(req.actor), action: def ? def.name : String(req.action).slice(0, 100), caseId: deniedCase, caseVersion: null,
        targetType: deniedTarget.type, targetId: deniedCase ?? deniedTarget.id, result: 'denied', status: e.status,
        reasonCode: e.code, reasonText: null, before: null, after: null,
      }));
    }
    throw e;
  }
}

async function perform(tx: Tx, action: string, actor: Actor, payload: Record<string, unknown>, locked: any): Promise<Change> {
  const m2 = await performM2(tx, action, actor, payload, locked);
  if (m2) return m2;
  switch (action) {
    case 'case.open': {
      const next = locked.lockedCounter.last_no + 1;
      if (next > 999) throw new EngineError('invalid_state', 'No case numbers left for 2027');
      const id = `PMGT-2027-${String(next).padStart(3, '0')}`;
      const d = derive('Draft', actor.userId);
      await tx.query('UPDATE case_counters SET last_no = $1 WHERE year = 2027', [next]);
      await tx.query(
        `INSERT INTO cases (id, buyer_org_id, status, responsible_user_id, next_action, deadline, open_gaps, version, created_at, created_by, next_action_changed_at)
         VALUES ($1, $2, 'Draft', $3, $4, NULL, 0, 1, now_demo(), $5, now_demo())`,
        [id, actor.orgId, d.responsible, d.nextAction, actor.userId]);
      await tx.query(
        `INSERT INTO case_assignments (id, case_id, user_id, org_id, role, permissions, status, created_at)
         VALUES (gen_random_uuid(), $1, $2, $3, 'buyer', ARRAY['case.view', 'case.cancel', 'rfq.manage'], 'active', now_demo())`,
        [id, actor.userId, actor.orgId]);
      return {
        caseId: id, caseVersion: 1, targetType: 'case', targetId: id, targetVersion: 1, before: null,
        after: { status: 'Draft', responsible: actor.short, nextAction: d.nextAction, version: 1 }, reason: null,
        outboxPayload: { status: 'Draft' }, result: { caseId: id, status: 'Draft' },
      };
    }
    case 'case.cancel': {
      const c = locked.lockedCase;
      const reason = reasonText(payload.reason, false);
      const status: CaseStatus = 'Cancelled';
      const d = derive(status, c.created_by);
      const version = c.version + 1;
      await tx.query(
        `UPDATE cases SET status = $2, responsible_user_id = $3, next_action = $4, version = $5,
                next_action_changed_at = CASE WHEN next_action IS DISTINCT FROM $4 THEN now_demo() ELSE next_action_changed_at END
          WHERE id = $1`, [c.id, status, d.responsible, d.nextAction, version]);
      return {
        caseId: c.id, caseVersion: version, targetType: 'case', targetId: c.id, targetVersion: version,
        before: { status: c.status, version: c.version }, after: { status, version }, reason,
        outboxPayload: { status }, result: { caseId: c.id, status },
      };
    }
    case 'membership.revoke': {
      const m = locked.lockedMembership;
      if (m.id === actor.membershipId) throw new EngineError('invalid_input', 'You cannot revoke your own membership');
      const reason = reasonText(payload.reason, true);
      const version = m.version + 1;
      await tx.query(
        `UPDATE memberships SET status = 'revoked', revoked_at = now_demo(), revoked_by = $2, revoke_reason = $3, version = $4 WHERE id = $1`,
        [m.id, actor.userId, reason, version]);
      const revoked = await tx.query(
        `UPDATE case_assignments SET status = 'revoked' WHERE user_id = $1 AND org_id = $2 AND status = 'active' RETURNING case_id`,
        [m.user_id, m.org_id]);
      return {
        caseId: null, caseVersion: null, targetType: 'membership', targetId: m.id, targetVersion: version,
        before: { status: 'active', version: m.version }, after: { status: 'revoked', version, assignmentsRevoked: revoked.length },
        reason, outboxPayload: { membershipId: m.id, assignmentsRevoked: revoked.length },
        result: { membershipId: m.id, status: 'revoked' },
      };
    }
    case 'clock.advance': {
      // JSON numbers; the HTML form route converts its strings first. Either whole hours, or whole minutes (sample story).
      const hours = payload.hours; const minutes = payload.minutes;
      const whole = (v: unknown, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max;
      if (minutes !== undefined && hours !== undefined) throw new EngineError('invalid_input', 'Give hours or minutes, not both');
      if (minutes !== undefined ? !whole(minutes, 14400) : !whole(hours, 240)) {
        throw new EngineError('invalid_input', minutes !== undefined ? 'minutes must be a whole number from 1 to 14400' : 'hours must be a whole number from 1 to 240');
      }
      const mins = minutes !== undefined ? (minutes as number) : (hours as number) * 60;
      const c = locked.lockedClock;
      const version = c.version + 1;
      const after = (await tx.query(
        `UPDATE demo_clock SET current_at = current_at + make_interval(mins => $1), version = $2 WHERE id = 1 RETURNING current_at`,
        [mins, version]))[0];
      const extras: Extra[] = await sweep(tx);
      return {
        caseId: null, caseVersion: null, targetType: 'demo_clock', targetId: '1', targetVersion: version,
        before: { at: new Date(c.current_at).toISOString(), version: c.version },
        after: { at: new Date(after.current_at).toISOString(), version, expired: extras.length }, reason: null,
        outboxPayload: minutes !== undefined ? { minutes } : { hours },
        result: { ...(minutes !== undefined ? { minutes } : { hours }), at: new Date(after.current_at).toISOString(), expired: extras.length }, extras,
      };
    }
    default:
      throw new EngineError('invalid_input', `Unknown action "${action}"`);
  }
}

/** demo.reset: permission-checked with the same table, but not an engine change (it drops and rebuilds the database). */
export async function resetDemo(db: Db, identity: Identity): Promise<void> {
  const actor = await db.tx((tx) => loadActor(tx, safeIdentity(identity).userId, safeIdentity(identity).orgId));
  if (!isActive(actor) || !hasPermission(actor, ACTIONS['demo.reset'])) {
    const err = new EngineError(isActive(actor) ? 'forbidden' : 'not_found');
    await db.tx((tx) => audit(tx, {
      actor: safeIdentity(identity), action: 'demo.reset', caseId: null, caseVersion: null, targetType: 'database', targetId: null,
      result: 'denied', status: err.status, reasonCode: err.code, reasonText: null, before: null, after: null,
    }));
    throw err;
  }
  await db.tx((tx) => rebuildDemo(tx, identity));
}

/** Drop and rebuild from migrations + seed; the first event of the new history says who reset it. */
export async function rebuildDemo(tx: Tx, identity: Identity | null): Promise<void> {
  await rebuildSchema(tx, seed);
  await audit(tx, {
    actor: identity ?? { userId: '00000000-0000-0000-0000-000000000000', orgId: '00000000-0000-0000-0000-000000000000' },
    action: 'demo.reset', caseId: null, caseVersion: null, targetType: 'database', targetId: null, result: 'ok', status: 200,
    reasonCode: null, reasonText: null, before: null, after: { rebuilt: 'migrations + seed', by: identity ? 'demo panel' : 'npm run demo:reset' },
  });
}

/** Write a denied audit event for a refused read (e.g. a hidden case opened by its address). */
export async function auditDeniedRead(db: Db, identity: Identity, action: string, targetType: string, targetId: string | null, status: 403 | 404 = 404) {
  await db.tx((tx) => audit(tx, {
    actor: safeIdentity(identity), action, caseId: null, caseVersion: null, targetType, targetId: targetId?.slice(0, 100) ?? null,
    result: 'denied', status, reasonCode: status === 404 ? 'not_found' : 'forbidden', reasonText: null, before: null, after: null,
  }));
}
