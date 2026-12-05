// Writes the synthetic seed. Runs only inside migrations/reset (never through a route).
import type { Tx } from '../src/db/db.js';
import { organizations, people, orgOf, DEMO_EPOCH, CLOCK_START } from './cast.js';

export async function seed(tx: Tx) {
  await tx.query('INSERT INTO demo_clock (id, epoch, current_at, version) VALUES (1, $1, $2, 1)', [DEMO_EPOCH, CLOCK_START]);
  await tx.query('INSERT INTO case_counters (year, last_no) VALUES (2027, 0)');
  for (const o of organizations) {
    await tx.query('INSERT INTO organizations (id, letter, name, kind, status) VALUES ($1, $2, $3, $4, $5)',
      [o.id, o.letter, o.name, o.kind, 'approved']);
  }
  let i = 0;
  for (const p of people) {
    i += 1;
    await tx.query('INSERT INTO users (id, persona_key, display_name, short_name, sort_order) VALUES ($1, $2, $3, $4, $5)',
      [p.userId, p.key, p.name, p.short, i]);
    await tx.query('INSERT INTO memberships (id, user_id, org_id, title, permissions) VALUES ($1, $2, $3, $4, $5)',
      [p.membershipId, p.userId, orgOf(p.org).id, p.title, p.permissions]);
    for (const g of p.grants) {
      await tx.query('INSERT INTO platform_grants (user_id, permission, granted_at) VALUES ($1, $2, $3)', [p.userId, g, CLOCK_START]);
    }
  }
}

export async function isSeeded(tx: Tx): Promise<boolean> {
  const r = await tx.query<{ n: number }>('SELECT count(*)::int AS n FROM users');
  return r[0].n > 0;
}
