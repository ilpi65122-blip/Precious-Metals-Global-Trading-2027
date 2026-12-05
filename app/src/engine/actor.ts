import type { Tx } from '../db/db.js';

export interface Actor {
  userId: string;
  personaKey: string;
  name: string;
  short: string;
  orgId: string;
  orgLetter: string;
  orgName: string;
  orgKind: 'trading' | 'platform';
  orgStatus: string;
  membershipId: string;
  membershipTitle: string;
  membershipStatus: 'active' | 'revoked';
  permissions: string[];
  grants: string[];
}

/** Server-side lookup of the person and their membership in the active org (BLUEPRINT ch. 5: derive actor server-side). */
export async function loadActor(tx: Tx, userId: string, orgId: string): Promise<Actor | null> {
  const rows = await tx.query(
    `SELECT u.id AS user_id, u.persona_key, u.display_name, u.short_name,
            o.id AS org_id, o.letter, o.name AS org_name, o.kind, o.status AS org_status,
            m.id AS membership_id, m.title, m.status AS m_status, m.permissions,
            coalesce((SELECT array_agg(g.permission ORDER BY g.permission) FROM platform_grants g WHERE g.user_id = u.id), '{}') AS grants
       FROM users u JOIN memberships m ON m.user_id = u.id JOIN organizations o ON o.id = m.org_id
      WHERE u.id = $1 AND o.id = $2`, [userId, orgId]);
  const r = rows[0];
  if (!r) return null;
  const active = r.m_status === 'active' && r.org_status === 'approved';
  return {
    userId: r.user_id, personaKey: r.persona_key, name: r.display_name, short: r.short_name,
    orgId: r.org_id, orgLetter: r.letter, orgName: r.org_name, orgKind: r.kind, orgStatus: r.org_status,
    membershipId: r.membership_id, membershipTitle: r.title, membershipStatus: r.m_status,
    permissions: active ? r.permissions : [],
    // Platform grants are valid only with an active membership in a platform org (design review 4.3).
    grants: active && r.kind === 'platform' ? r.grants : [],
  };
}

export function isActive(a: Actor | null): a is Actor {
  // m2: a suspended organization's people stay signed in (they can read), but hold no permission and every
  // action is refused with "Supplier organization not active" (gate G-Eligibility, T25).
  return !!a && a.membershipStatus === 'active';
}
