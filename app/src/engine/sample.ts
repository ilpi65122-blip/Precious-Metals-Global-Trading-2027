// The sample story (job m2, "Task" step 10): steps 2 to 5 of the demo, played through workflow.apply as the
// synthetic people, with the demo clock moved to each step's time. Nothing is written directly: every step
// is a normal engine action and writes its own audit and outbox events, marked `demo.sample`.
// SYNTHETIC DEMO figures from the design review, 3.2: never market prices.
import type { Db } from '../db/db.js';
import { people, orgOf, type PersonaKey } from '../../seed/cast.js';
import { loadActor, isActive } from './actor.js';
import { EngineError } from './errors.js';
import { ACTIONS, hasPermission } from './transitions.js';
import { apply, auditDeniedRead, type Identity } from './workflow.js';

const who = (k: PersonaKey): Identity => { const p = people.find((x) => x.key === k)!; return { userId: p.userId, orgId: orgOf(p.org).id }; };

export const SAMPLE_REQUEST = {
  metal: 'Gold bars', grossG: '1000.000', fineness: '999.0', currency: 'SYN', priceBasis: 'per fine gram', region: 'Region North',
  deliveryFrom: 'D5', deliveryTo: 'D9', quoteDeadline: 'D2 17:00', decideBy: 'D4 17:00',
};
const QUOTE = { currency: 'SYN', priceBasis: 'per fine gram' };

export async function loadSample(db: Db, identity: Identity): Promise<{ caseId: string }> {
  const actor = await db.tx((tx) => loadActor(tx, identity.userId, identity.orgId));
  if (!isActive(actor) || !hasPermission(actor, ACTIONS['demo.sample'])) {
    await auditDeniedRead(db, identity, 'demo.sample', 'database', null, isActive(actor) ? 403 : 404);
    throw new EngineError(isActive(actor) ? 'forbidden' : 'not_found');
  }
  const state = (await db.tx((tx) => tx.query(
    `SELECT (SELECT count(*)::int FROM cases) AS cases,
            (SELECT (extract(epoch FROM current_at - epoch) / 60)::int FROM demo_clock WHERE id = 1) AS mins`)))[0];
  // The clock never moves back (A23): the story starts at D0 14:00 at the latest and needs an empty desk.
  if (state.cases > 0 || state.mins >= 14 * 60) throw new EngineError('invalid_state', 'Reset the demo first');

  const clockTo = async (mins: number) => {
    const c = (await db.tx((tx) => tx.query(`SELECT version, (extract(epoch FROM current_at - epoch) / 60)::int AS mins FROM demo_clock WHERE id = 1`)))[0];
    if (mins > c.mins) await apply(db, { action: 'clock.advance', actor: identity, expectedVersion: c.version, payload: { minutes: mins - c.mins }, sample: true });
  };
  const caseVersion = async (id: string) => (await db.tx((tx) => tx.query('SELECT version FROM cases WHERE id = $1', [id])))[0].version as number;
  const invVersion = async (id: string, k: PersonaKey) => (await db.tx((tx) => tx.query(
    'SELECT version FROM invitations WHERE case_id = $1 AND supplier_org_id = $2', [id, who(k).orgId])))[0].version as number;

  const opened = await apply(db, { action: 'case.open', actor: who('ana'), sample: true });
  const caseId = opened.caseId!;
  await apply(db, { action: 'rfq.publish', caseId, actor: who('ana'), expectedVersion: await caseVersion(caseId), sample: true,
    payload: { ...SAMPLE_REQUEST, invitees: [orgOf('B').id, orgOf('C').id] } });
  await clockTo(14 * 60); // D0 14:00
  await apply(db, { action: 'quote.submit', caseId, actor: who('ben'), expectedVersion: await invVersion(caseId, 'ben'), sample: true,
    payload: { ...QUOTE, unitPrice: '50.10', freight: '150.00', insurance: 'in freight', taxStatus: 'excluded', validUntil: 'D3 17:00' } });
  await clockTo(1440 + 10 * 60); // D1 10:00
  await apply(db, { action: 'quote.revise', caseId, actor: who('ben'), expectedVersion: await invVersion(caseId, 'ben'), sample: true,
    payload: { ...QUOTE, unitPrice: '49.80', freight: '120.00', insurance: 'in freight', taxStatus: 'excluded', validUntil: 'D3 17:00' } });
  await clockTo(1440 + 11 * 60 + 30); // D1 11:30
  await apply(db, { action: 'quote.submit', caseId, actor: who('cara'), expectedVersion: await invVersion(caseId, 'cara'), sample: true,
    payload: { ...QUOTE, unitPrice: '49.70', validUntil: 'D2 12:00' } });
  await db.tx((tx) => tx.query(
    `INSERT INTO audit_events (at, actor_user_id, actor_org_id, action, target_type, result, status_code, reason_code, after)
     VALUES (now_demo(), $1, $2, 'demo.sample', 'database', 'ok', 200, 'demo.sample', $3)`,
    [identity.userId, identity.orgId, JSON.stringify({ caseId, played: 'steps 2 to 5 as Ana, Ben and Cara' })]));
  return { caseId };
}
