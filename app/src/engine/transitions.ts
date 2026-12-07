// The one transition table (design review 3.1): it drives the engine checks, the buttons (can{}),
// the generated allow/deny tests (T13) and docs/api-contract.md 2.1. Keep them in step.
import type { Actor } from './actor.js';

export type CaseStatus = 'Draft' | 'Request issued' | 'Quotes under review' | 'Correction requested'
  | 'Revised quote under review' | 'Discussion open' | 'Closed' | 'Expired' | 'Cancelled' | 'Superseded';

export type Target = 'case' | 'membership' | 'clock' | 'counter' | 'database' | 'invitation' | 'org';

export interface ActionDef {
  name: string;
  target: Target;
  /** Who may: membership permission, case-assignment permission or platform grant. */
  needs: { membership?: string; assignment?: string; grant?: string; orgKind?: 'trading' | 'platform' };
  /** Allowed source states (case status or membership status). */
  from?: string[];
  versioned: boolean;
  outbox?: string;
  /** The outbox event is readable by the buyer's organization only (m3: the buyer's own review work). */
  buyerOnly?: boolean;
  viaEngine: boolean;
}

const OPEN_STATES = ['Request issued', 'Quotes under review', 'Correction requested', 'Revised quote under review'];
const REVIEW_STATES = ['Quotes under review', 'Correction requested', 'Revised quote under review'];

export const ACTIONS: Record<string, ActionDef> = {
  'case.open': { name: 'case.open', target: 'counter', needs: { membership: 'rfq.create', orgKind: 'trading' }, versioned: false, outbox: 'case.opened', viaEngine: true },
  'case.cancel': { name: 'case.cancel', target: 'case', needs: { assignment: 'case.cancel' }, from: ['Draft'], versioned: true, outbox: 'case.cancelled', viaEngine: true },
  'membership.revoke': { name: 'membership.revoke', target: 'membership', needs: { membership: 'members.revoke' }, from: ['active'], versioned: true, outbox: 'membership.revoked', viaEngine: true },
  'clock.advance': { name: 'clock.advance', target: 'clock', needs: { grant: 'demo.control' }, versioned: true, outbox: 'clock.advanced', viaEngine: true },
  // m2: request, invitations, private quotes, organization status (design review 3.3, 4.2).
  'rfq.save': { name: 'rfq.save', target: 'case', needs: { assignment: 'rfq.manage' }, from: ['Draft'], versioned: true, outbox: 'rfq.draft_saved', viaEngine: true },
  'rfq.publish': { name: 'rfq.publish', target: 'case', needs: { assignment: 'rfq.manage' }, from: ['Draft'], versioned: true, outbox: 'rfq.published', viaEngine: true },
  'invitation.add': { name: 'invitation.add', target: 'case', needs: { assignment: 'rfq.manage' }, from: OPEN_STATES, versioned: true, outbox: 'invitation.created', viaEngine: true },
  'invitation.revoke': { name: 'invitation.revoke', target: 'case', needs: { assignment: 'rfq.manage' }, from: OPEN_STATES, versioned: true, outbox: 'invitation.revoked', viaEngine: true },
  'rfq.cancel': { name: 'rfq.cancel', target: 'case', needs: { assignment: 'rfq.manage' }, from: OPEN_STATES, versioned: true, outbox: 'rfq.cancelled', viaEngine: true },
  // m3: the buyer records what she compared, and returns a quote to its supplier with a reason (design review 3.3, 4.2).
  'comparison.snapshot': { name: 'comparison.snapshot', target: 'case', needs: { assignment: 'rfq.manage' }, from: REVIEW_STATES, versioned: true, outbox: 'comparison.reviewed', buyerOnly: true, viaEngine: true },
  'correction.request': { name: 'correction.request', target: 'case', needs: { assignment: 'rfq.manage' }, from: REVIEW_STATES, versioned: true, outbox: 'correction.requested', viaEngine: true },
  // Supplier actions lock the case, then the supplier's own invitation; expectedVersion is the invitation's version.
  'quote.submit': { name: 'quote.submit', target: 'invitation', needs: { assignment: 'quote.submit' }, versioned: true, outbox: 'quote.submitted', viaEngine: true },
  'quote.revise': { name: 'quote.revise', target: 'invitation', needs: { assignment: 'quote.submit' }, versioned: true, outbox: 'quote.revised', viaEngine: true },
  'quote.withdraw': { name: 'quote.withdraw', target: 'invitation', needs: { assignment: 'quote.submit' }, versioned: true, outbox: 'quote.withdrawn', viaEngine: true },
  'org.suspend': { name: 'org.suspend', target: 'org', needs: { grant: 'org.status' }, from: ['approved'], versioned: false, outbox: 'org.suspended', viaEngine: true },
  'org.reinstate': { name: 'org.reinstate', target: 'org', needs: { grant: 'org.status' }, from: ['suspended'], versioned: false, outbox: 'org.reinstated', viaEngine: true },
  // Plays the sample story as normal engine actions of the synthetic people (src/engine/sample.ts).
  'demo.sample': { name: 'demo.sample', target: 'database', needs: { grant: 'demo.control' }, versioned: false, viaEngine: false },
  // The only change outside the engine: drop and rebuild the database (instruction "Working means" 1).
  'demo.reset': { name: 'demo.reset', target: 'database', needs: { grant: 'demo.control' }, versioned: false, viaEngine: false },
};

export const NEXT_ACTION_PUBLISH = 'Publish request';
export const NEXT_ACTION_QUOTE = 'Submit your quote';
export const NEXT_ACTION_COMPARE = 'Compare and decide';
export const NEXT_ACTION_CORRECT = 'Submit revised quote';

/** Status → responsible and next action (design review 4.2, the m1 part). */
export function derive(status: CaseStatus, buyerUserId: string, supplierUserId: string | null = null): { responsible: string | null; nextAction: string | null } {
  switch (status) {
    case 'Draft': return { responsible: buyerUserId, nextAction: NEXT_ACTION_PUBLISH };
    case 'Request issued': return { responsible: null, nextAction: NEXT_ACTION_QUOTE };
    case 'Quotes under review': case 'Revised quote under review': return { responsible: buyerUserId, nextAction: NEXT_ACTION_COMPARE };
    case 'Correction requested': return { responsible: supplierUserId, nextAction: NEXT_ACTION_CORRECT };
    case 'Cancelled': case 'Closed': case 'Expired': case 'Superseded': return { responsible: null, nextAction: null };
    default: throw new Error(`status ${status} is not reachable in m3`);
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

export interface GlobalCan { openCase: boolean; revokeMembers: boolean; advanceClock: boolean; resetDemo: boolean; viewTower: boolean; orgStatus: boolean; loadSample: boolean }

export function canGlobal(actor: Actor): GlobalCan {
  return {
    openCase: hasPermission(actor, ACTIONS['case.open']),
    revokeMembers: hasPermission(actor, ACTIONS['membership.revoke']),
    advanceClock: hasPermission(actor, ACTIONS['clock.advance']),
    resetDemo: hasPermission(actor, ACTIONS['demo.reset']),
    viewTower: actor.grants.includes('tower.view'),
    orgStatus: hasPermission(actor, ACTIONS['org.suspend']),
    loadSample: hasPermission(actor, ACTIONS['demo.sample']),
  };
}

export interface CaseCan { cancel: boolean; saveRfq: boolean; publishRfq: boolean; invite: boolean; revokeInvitation: boolean; cancelRfq: boolean; snapshot: boolean; requestCorrection: boolean }

/** `gates.beforeDeadline` = the request's quote deadline has not passed (G-Window): no invitation after it. */
export function canCase(actor: Actor, status: string, assignmentPerms: string[], gates: { beforeDeadline?: boolean; beforeDecideBy?: boolean } = {}): CaseCan {
  const ok = (name: string) => { const d = ACTIONS[name]; return hasPermission(actor, d, assignmentPerms) && (!d.from || d.from.includes(status)); };
  return {
    cancel: ok('case.cancel'), saveRfq: ok('rfq.save'), publishRfq: ok('rfq.publish'), invite: ok('invitation.add') && gates.beforeDeadline !== false,
    revokeInvitation: ok('invitation.revoke'), cancelRfq: ok('rfq.cancel'),
    snapshot: ok('comparison.snapshot'), requestCorrection: ok('correction.request') && gates.beforeDecideBy !== false,
  };
}

export interface QuoteCan { submit: boolean; revise: boolean; withdraw: boolean }

/** Supplier buttons. `q` is what the supplier's own invitation and quote look like now (same checks as the engine gates). */
export function canQuote(actor: Actor, assignmentPerms: string[], q: { rfqOpen: boolean; beforeDeadline: boolean; beforeDecideBy?: boolean; quoteStatus: string | null; quoteValid: boolean }): QuoteCan {
  const perm = hasPermission(actor, ACTIONS['quote.submit'], assignmentPerms) && actor.orgStatus === 'approved' && q.rfqOpen;
  const live = q.quoteStatus === 'under_review' && q.quoteValid;
  // G-Window: free revisions until the quote deadline; an answer to a correction until decide-by.
  const answer = q.quoteStatus === 'correction_requested' && q.quoteValid && q.beforeDecideBy !== false;
  return { submit: perm && q.beforeDeadline && q.quoteStatus === null, revise: perm && ((q.beforeDeadline && live) || answer), withdraw: perm && (live || (q.quoteStatus === 'correction_requested' && q.quoteValid)) };
}
