// The one transition table (design review 3.1): it drives the engine checks, the buttons (can{}),
// the generated allow/deny tests (T13) and docs/api-contract.md 2.1. Keep them in step.
import type { Actor } from './actor.js';

export type CaseStatus = 'Draft' | 'Request issued' | 'Quotes under review' | 'Correction requested'
  | 'Revised quote under review' | 'Discussion open' | 'Closed' | 'Expired' | 'Cancelled' | 'Superseded';

export type Target = 'case' | 'membership' | 'clock' | 'counter' | 'database';

export interface ActionDef {
  name: string;
  target: Target;
  /** Who may: membership permission, case-assignment permission or platform grant. */
  needs: { membership?: string; assignment?: string; grant?: string; orgKind?: 'trading' | 'platform' };
  /** Allowed source states (case status or membership status). */
  from?: string[];
  versioned: boolean;
  outbox?: string;
  viaEngine: boolean;
}

export const ACTIONS: Record<string, ActionDef> = {
  'case.open': { name: 'case.open', target: 'counter', needs: { membership: 'rfq.create', orgKind: 'trading' }, versioned: false, outbox: 'case.opened', viaEngine: true },
  'case.cancel': { name: 'case.cancel', target: 'case', needs: { assignment: 'case.cancel' }, from: ['Draft'], versioned: true, outbox: 'case.cancelled', viaEngine: true },
  'membership.revoke': { name: 'membership.revoke', target: 'membership', needs: { membership: 'members.revoke' }, from: ['active'], versioned: true, outbox: 'membership.revoked', viaEngine: true },
  'clock.advance': { name: 'clock.advance', target: 'clock', needs: { grant: 'demo.control' }, versioned: true, outbox: 'clock.advanced', viaEngine: true },
  // The only change outside the engine: drop and rebuild the database (instruction "Working means" 1).
  'demo.reset': { name: 'demo.reset', target: 'database', needs: { grant: 'demo.control' }, versioned: false, viaEngine: false },
};

export const NEXT_ACTION_PUBLISH = 'Publish request (comes in m2)';

/** Status → responsible and next action (design review 4.2, the m1 part). */
export function derive(status: CaseStatus, buyerUserId: string): { responsible: string | null; nextAction: string | null } {
  switch (status) {
    case 'Draft': return { responsible: buyerUserId, nextAction: NEXT_ACTION_PUBLISH };
    case 'Cancelled': case 'Closed': case 'Expired': case 'Superseded': return { responsible: null, nextAction: null };
    default: throw new Error(`status ${status} is not reachable in m1`);
  }
}

export function hasPermission(actor: Actor, def: ActionDef, assignmentPerms: string[] = []): boolean {
  const n = def.needs;
  if (n.orgKind && actor.orgKind !== n.orgKind) return false;
  if (n.membership && !actor.permissions.includes(n.membership)) return false;
  if (n.grant && !actor.grants.includes(n.grant)) return false;
  if (n.assignment && !assignmentPerms.includes(n.assignment)) return false;
  return true;
}

export interface GlobalCan { openCase: boolean; revokeMembers: boolean; advanceClock: boolean; resetDemo: boolean; viewTower: boolean }

export function canGlobal(actor: Actor): GlobalCan {
  return {
    openCase: hasPermission(actor, ACTIONS['case.open']),
    revokeMembers: hasPermission(actor, ACTIONS['membership.revoke']),
    advanceClock: hasPermission(actor, ACTIONS['clock.advance']),
    resetDemo: hasPermission(actor, ACTIONS['demo.reset']),
    viewTower: actor.grants.includes('tower.view'),
  };
}

export function canCase(actor: Actor, status: string, assignmentPerms: string[]): { cancel: boolean } {
  const d = ACTIONS['case.cancel'];
  return { cancel: hasPermission(actor, d, assignmentPerms) && d.from!.includes(status) };
}
