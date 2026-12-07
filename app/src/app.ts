// Fastify app: pages and JSON routes. Routes never write business tables: every change calls workflow.apply.
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import { createReadStream } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from './db/db.js';
import { loadActor, isActive, type Actor } from './engine/actor.js';
import { canGlobal, canCase, canQuote, canRoom } from './engine/transitions.js';
import { apply, resetDemo, auditDeniedRead, type ApplyRequest } from './engine/workflow.js';
import { EngineError } from './engine/errors.js';
import * as reads from './reads.js';
import * as views from './web/views.js';
import * as m2 from './reads-m2.js';
import * as views2 from './web/views-m2.js';
import { loadSample } from './engine/sample.js';
import * as m4 from './reads-m4.js';
import * as views4 from './web/views-m4.js';
import * as m5 from './reads-m5.js';
import * as views5 from './web/views-m5.js';
import { html } from './web/html.js';
import { serviceAuth, servicePoll, servicePropose, serviceAck, registerToken, sha256, ServiceError } from './engine/m5.js';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const COOKIE = 'pmgt_session';
const STATIC: Record<string, string> = { 'app.css': 'text/css; charset=utf-8', 'vault.css': 'text/css; charset=utf-8', 'light.js': 'text/javascript; charset=utf-8', 'sunset-waterfront.png': 'image/png' };

declare module 'fastify' {
  interface FastifyRequest { actor: Actor | null; sessionState: 'none' | 'active' | 'ended' }
}

export interface AppOptions {
  db: Db; cookieSecret: string; logger?: boolean;
  /** m5: the JARVIS worker's token. Only its hash is kept (in memory here, and in `service_tokens`). Without it the service routes refuse everyone. */
  jarvisToken?: string;
}

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const { db } = opts;
  const app = Fastify({ logger: opts.logger ?? false });
  await app.register(cookie, { secret: opts.cookieSecret });
  await app.register(formbody);
  const jarvisHash = opts.jarvisToken ? sha256(opts.jarvisToken) : null;
  if (jarvisHash) await registerToken(db, jarvisHash);
  app.decorateRequest('actor', null);
  app.decorateRequest('sessionState', 'none');

  // Every request: derive the actor server-side from the signed cookie and re-check the membership (revocation, T22).
  app.addHook('preHandler', async (req, reply) => {
    req.actor = null; req.sessionState = 'none';
    const raw = req.cookies[COOKIE];
    if (!raw) return;
    const un = req.unsignCookie(raw);
    if (!un.valid || !un.value) return;
    const [userId, orgId] = un.value.split('|');
    const actor = await db.tx((tx) => loadActor(tx, userId, orgId)).catch(() => null);
    if (isActive(actor)) { req.actor = actor; req.sessionState = 'active'; return; }
    req.sessionState = 'ended';
    reply.clearCookie(COOKIE, { path: '/' });
  });

  const ctx = async (req: FastifyRequest): Promise<views.PageCtx> => ({
    actor: req.actor, can: req.actor ? canGlobal(req.actor) : null,
    clock: req.actor ? await reads.readClock(db) : null, path: req.url.split('?')[0],
  });
  const sendHtml = (reply: FastifyReply, body: string, status = 200) => reply.code(status).type('text/html; charset=utf-8').send(body);
  const notFoundJson = (reply: FastifyReply) => reply.code(404).send(new EngineError('not_found').toJSON());
  const identity = (a: Actor) => ({ userId: a.userId, orgId: a.orgId });

  /** HTML pages that need a signed-in person: not signed in → sign-in page; access ended → sign-in with the notice. */
  const requirePage = (req: FastifyRequest, reply: FastifyReply): Actor | null => {
    if (req.actor) return req.actor;
    reply.redirect(req.sessionState === 'ended' ? '/sign-in?ended=1' : '/sign-in', 303);
    return null;
  };

  // ---------- Static ----------
  app.get('/static/:file', async (req, reply) => {
    const file = (req.params as any).file as string;
    const type = STATIC[file];
    if (!type) return reply.code(404).send('Not found');
    return reply.type(type).header('cache-control', 'public, max-age=3600').send(createReadStream(join(PUBLIC_DIR, file)));
  });

  // ---------- Public ----------
  app.get('/', async (req, reply) => sendHtml(reply, views.publicPage({ actor: null, can: null, clock: null, path: '/' })));
  app.get('/request-access', async (req, reply) => sendHtml(reply, views.requestAccessPage({ actor: null, can: null, clock: null, path: '/request-access' })));
  app.get('/sign-in', async (req, reply) => {
    const ended = (req.query as any).ended === '1' || req.sessionState === 'ended';
    sendHtml(reply, views.signInPage({ actor: null, can: null, clock: null, path: '/sign-in' }, await reads.signInList(db), ended));
  });
  app.post('/sign-in', async (req, reply) => {
    const key = String((req.body as any)?.persona ?? '');
    const row = (await db.tx((tx) => tx.query(
      `SELECT u.id AS user_id, m.org_id FROM users u JOIN memberships m ON m.user_id = u.id WHERE u.persona_key = $1 ORDER BY m.status LIMIT 1`, [key])))[0];
    if (!row) return reply.redirect('/sign-in', 303);
    const actor = await db.tx((tx) => loadActor(tx, row.user_id, row.org_id));
    if (!isActive(actor)) {
      await auditDeniedRead(db, { userId: row.user_id, orgId: row.org_id }, 'session.sign_in', 'membership', null);
      reply.clearCookie(COOKIE, { path: '/' }); return reply.redirect('/sign-in?ended=1', 303);
    }
    reply.setCookie(COOKIE, `${actor.userId}|${actor.orgId}`, { path: '/', httpOnly: true, sameSite: 'lax', signed: true });
    return reply.redirect(actor.grants.includes('tower.view') ? '/tower' : '/desk', 303);
  });
  app.post('/sign-out', async (req, reply) => { reply.clearCookie(COOKIE, { path: '/' }); return reply.redirect('/', 303); });

  // ---------- Desk ----------
  app.get('/desk', async (req, reply) => {
    const a = requirePage(req, reply); if (!a) return;
    if (a.grants.includes('tower.view')) return reply.redirect('/tower', 303);
    if (a.orgKind === 'platform') return sendHtml(reply, views.placeholderDesk(await ctx(req)));
    const msg = (req.query as any).msg;
    sendHtml(reply, views.deskPage(await ctx(req), [...(await reads.listCases(db, a)), ...(await m2.supplierCases(db, a))], randomUUID(), typeof msg === 'string' ? msg.slice(0, 200) : undefined,
      views5.deskCard(await m5.deskJarvis(db, a))));
  });
  app.post('/desk/cases', async (req, reply) => {
    const a = requirePage(req, reply); if (!a) return;
    try {
      const r = await apply(db, { action: 'case.open', actor: identity(a), payload: {}, idempotencyKey: (req.body as any)?.idempotencyKey || null });
      return reply.redirect(`/cases/${r.caseId}`, 303);
    } catch (e) { return pageError(req, reply, e); }
  });

  // ---------- Case ----------
  app.get('/cases/:id', async (req, reply) => {
    const id = (req.params as any).id as string;
    if (!req.actor) {
      if (req.sessionState === 'ended') return sendHtml(reply, views.notFoundPage({ actor: null, can: null, clock: null, path: '' }), 404);
      return sendHtml(reply, views.notFoundPage({ actor: null, can: null, clock: null, path: '' }), 404);
    }
    const q = req.query as any;
    return renderCase(req, reply, id, { message: typeof q.msg === 'string' ? q.msg.slice(0, 300) : undefined, info: typeof q.info === 'string' ? q.info.slice(0, 300) : undefined });
  });

  /** The case page for whoever may see it: the buyer's page, a supplier's own slice, or 404 with a denied audit event. */
  async function renderCase(req: FastifyRequest, reply: FastifyReply, id: string, o: { message?: string; info?: string; posted?: views2.Posted; status?: number } = {}) {
    const actor = req.actor!;
    const found = await reads.getCase(db, actor, id);
    if (found) {
      const br = await m2.buyerRequest(db, actor, id);
      const can = canCase(actor, found.c.status, found.assignmentPerms, { beforeDeadline: br.rfq?.beforeDeadline, beforeDecideBy: br.rfq?.beforeDecideBy });
      const published = !!br.rfq && br.rfq.status !== 'draft';
      const request = html`${views2.requestSection(await ctx(req), found.c, can, br, o.posted, o.info)}${published ? views5.buyerPanel(await ctx(req), found.c, can, await m5.jarvisCase(db, actor, id, 'buyer')) : ''}`;
      return sendHtml(reply, views.casePage(await ctx(req), found.c, can, await reads.caseAudit(db, actor, id), o.message, request), o.status ?? 200);
    }
    const s = await m2.supplierCase(db, actor, id);
    if (s) {
      return sendHtml(reply, views2.supplierCasePage(await ctx(req), s, canQuote(actor, s.perms, s.state), await reads.caseAudit(db, actor, id), o.message, o.info, o.posted,
        views5.supplierPanel(s.c, await m5.jarvisCase(db, actor, id, 'supplier'))), o.status ?? 200);
    }
    await auditDeniedRead(db, identity(actor), 'case.view', 'case', id);
    return sendHtml(reply, views.notFoundPage(await ctx(req)), 404);
  }
  const caseSeen = async (actor: Actor, id: string) => !!(await reads.getCase(db, actor, id)) || !!(await m2.supplierCase(db, actor, id));
  const back = (id: string, key: 'msg' | 'info', text: string) => `/cases/${encodeURIComponent(id)}?${key}=${encodeURIComponent(text)}`;

  /** A form post that runs one engine action on a case, then returns to the case page. */
  function caseAction(path: string, build: (b: any, params: any) => { action: string; payload: Record<string, unknown>; info?: (r: any) => string | undefined; keepForm?: boolean }) {
    app.post(path, async (req, reply) => {
      const id = (req.params as any).id as string;
      if (!req.actor) return sendHtml(reply, views.notFoundPage({ actor: null, can: null, clock: null, path: '' }), 404);
      const b = (req.body ?? {}) as any;
      const spec = build(b, req.params);
      try {
        const r = await apply(db, { caseId: id, action: spec.action, actor: identity(req.actor), expectedVersion: b.expectedVersion, payload: spec.payload });
        const info = spec.info?.(r.result);
        return reply.redirect(info ? back(id, 'info', info) : `/cases/${encodeURIComponent(id)}`, 303);
      } catch (e) {
        if (e instanceof EngineError && e.status !== 404) {
          // Keep what the person typed: show the form again with the reason (nothing was saved).
          if (spec.keepForm && e.code !== 'stale_version') return renderCase(req, reply, id, { message: e.message, posted: b, status: e.status });
          return reply.redirect(back(id, 'msg', e.message), 303);
        }
        return pageError(req, reply, e);
      }
    });
  }
  const list = (v: unknown) => (v === undefined || v === '' ? [] : Array.isArray(v) ? v : [v]);
  caseAction('/cases/:id/rfq', (b) => ({
    action: b.do === 'publish' ? 'rfq.publish' : 'rfq.save', keepForm: true,
    payload: { metal: b.metal, grossG: b.grossG, fineness: b.fineness, currency: b.currency, priceBasis: b.priceBasis, region: b.region,
      deliveryFrom: b.deliveryFrom, deliveryTo: b.deliveryTo, quoteDeadline: b.quoteDeadline, decideBy: b.decideBy, invitees: list(b.invitees) },
    info: (r) => (r.rfqStatus === 'draft' ? `Draft saved. Fine g ${r.fineG} (computed by the server).` : undefined),
  }));
  caseAction('/cases/:id/invitations', (b) => ({ action: 'invitation.add', payload: { supplierOrgId: b.supplierOrgId } }));
  caseAction('/cases/:id/invitations/:iid/revoke', (b, p) => ({ action: 'invitation.revoke', payload: { invitationId: p.iid, reason: b.reason } }));
  caseAction('/cases/:id/rfq/cancel', (b) => ({ action: 'rfq.cancel', payload: { reason: b.reason } }));
  caseAction('/cases/:id/quote', (b) => ({
    action: b.do === 'revise' ? 'quote.revise' : 'quote.submit', keepForm: true,
    payload: { currency: b.currency, priceBasis: b.priceBasis, unitPrice: b.unitPrice, freight: b.freight, insurance: b.insurance, taxStatus: b.taxStatus, validUntil: b.validUntil },
    info: (r) => `Revision ${r.revisionNo} submitted. Goods total ${m2.group(r.goodsTotal)} ${r.currency} (server).`
      + (r.gaps.length ? ` ${r.gaps.length} ${r.gaps.length === 1 ? 'gap' : 'gaps'}: ${r.gaps.join(', ')}. Each blank will show as a gap to the buyer.` : ''),
  }));
  caseAction('/cases/:id/comparison/review', () => ({ action: 'comparison.snapshot', payload: {}, info: (r) => `Reviewed as ${r.label}.` }));
  caseAction('/cases/:id/corrections', (b) => ({ action: 'correction.request', payload: { revisionId: b.revisionId, reason: b.reason }, info: () => 'Correction requested. The supplier sees your reason only.' }));
  caseAction('/cases/:id/quote/withdraw', (b) => ({ action: 'quote.withdraw', payload: { reason: b.reason }, info: () => 'Quote withdrawn.' }));

  // ---------- m5: JARVIS (simulated) on a case ----------
  caseAction('/cases/:id/jarvis/explain', (b) => ({ action: 'jarvis.explain.request', payload: { snapshotId: b.snapshotId }, info: (r) => `JARVIS was asked to explain ${r.label}.` }));
  caseAction('/cases/:id/jarvis/drafts/:draftId/approve', (b, p) => ({ action: 'jarvis.draft.approve', payload: { draftId: p.draftId, body: b.body },
    info: (r) => (r.draftStatus === 'blocked' ? 'Draft blocked: the person it was written to no longer has access. Nothing was requested.' : 'Draft approved. Correction requested: the supplier sees your text as the reason.') }));
  caseAction('/cases/:id/jarvis/drafts/:draftId/reject', (_b, p) => ({ action: 'jarvis.draft.reject', payload: { draftId: p.draftId }, info: () => 'Draft rejected. Nothing was requested.' }));

  // ---------- m4: open a discussion, and the room ----------
  const notFoundPage = async (req: FastifyRequest, reply: FastifyReply) => sendHtml(reply, views.notFoundPage(req.actor ? await ctx(req) : { actor: null, can: null, clock: null, path: '' }), 404);
  app.get('/cases/:id/discussion/new', async (req, reply) => {
    const id = (req.params as any).id as string; const q = req.query as any;
    if (!req.actor) return notFoundPage(req, reply);
    const found = await reads.getCase(db, req.actor, id);
    const br = found && await m2.buyerRequest(db, req.actor, id);
    const col = br?.comparison.columns.find((x) => x.revision.id === q.revision);
    if (!found || !br || !col) { await auditDeniedRead(db, identity(req.actor), 'discussion.confirm.view', 'case', id); return notFoundPage(req, reply); }
    const can = canCase(req.actor, found.c.status, found.assignmentPerms, { beforeDeadline: br.rfq?.beforeDeadline, beforeDecideBy: br.rfq?.beforeDecideBy });
    if (!can.openDiscussion) return reply.redirect(back(id, 'msg', br.comparison.discussion ? 'Another quote is already selected' : 'A discussion cannot be opened on this case now.'), 303);
    const others = br.comparison.columns.filter((x) => x.quoteId !== col.quoteId && (x.status === 'under_review' || x.status === 'correction_requested')).map((x) => x.supplier);
    return sendHtml(reply, views4.discussionConfirmPage(await ctx(req), found.c, col, br.comparison, others, randomUUID(), typeof q.msg === 'string' ? q.msg.slice(0, 300) : undefined));
  });
  app.post('/cases/:id/discussion', async (req, reply) => {
    const id = (req.params as any).id as string;
    if (!req.actor) return notFoundPage(req, reply);
    const b = (req.body ?? {}) as any;
    try {
      await apply(db, { caseId: id, action: 'room.open', actor: identity(req.actor), expectedVersion: b.expectedVersion, idempotencyKey: b.idempotencyKey || null,
        payload: { revisionId: b.revisionId, snapshotId: b.snapshotId, acknowledgedGaps: list(b.ack) } });
      return reply.redirect(`/cases/${encodeURIComponent(id)}/room?info=${encodeURIComponent('Discussion opened. Nothing was accepted, ordered or paid.')}`, 303);
    } catch (e) {
      if (e instanceof EngineError && e.status !== 404) {
        if (e.code === 'invalid_input' && typeof b.revisionId === 'string' && /^[0-9a-f-]{36}$/i.test(b.revisionId)) {
          return reply.redirect(`/cases/${encodeURIComponent(id)}/discussion/new?revision=${b.revisionId}&msg=${encodeURIComponent(e.message)}`, 303);
        }
        return reply.redirect(back(id, 'msg', e.message), 303);
      }
      return pageError(req, reply, e);
    }
  });
  app.get('/cases/:id/room', async (req, reply) => {
    const id = (req.params as any).id as string; const q = req.query as any;
    if (!req.actor) return notFoundPage(req, reply);
    const room = await m4.roomView(db, req.actor, id);
    const cv = room && ((await reads.getCase(db, req.actor, id))?.c ?? (await m2.supplierCase(db, req.actor, id))?.c);
    if (!room || !cv) { await auditDeniedRead(db, identity(req.actor), 'room.view', 'room', id); return notFoundPage(req, reply); }
    return sendHtml(reply, views4.roomPage(await ctx(req), cv, room, canRoom(req.actor, room.status, room.perms), [randomUUID(), randomUUID(), randomUUID()],
      typeof q.msg === 'string' ? q.msg.slice(0, 300) : undefined, typeof q.info === 'string' ? q.info.slice(0, 300) : undefined));
  });
  /** A form post that runs one room action, then returns to the room. */
  function roomPost(path: string, build: (b: any, params: any) => { action: string; payload: Record<string, unknown>; anchor?: string; info?: string }) {
    app.post(path, async (req, reply) => {
      const id = (req.params as any).id as string;
      if (!req.actor) return notFoundPage(req, reply);
      const b = (req.body ?? {}) as any; const spec = build(b, req.params);
      const room = `/cases/${encodeURIComponent(id)}/room`;
      try {
        await apply(db, { caseId: id, action: spec.action, actor: identity(req.actor), payload: spec.payload, idempotencyKey: b.idempotencyKey || null });
        return reply.redirect(`${room}${spec.info ? `?info=${encodeURIComponent(spec.info)}` : ''}${spec.anchor ?? ''}`, 303);
      } catch (e) {
        if (e instanceof EngineError && e.status !== 404) return reply.redirect(`${room}?msg=${encodeURIComponent(e.message)}`, 303);
        return pageError(req, reply, e);
      }
    });
  }
  roomPost('/cases/:id/room/messages', (b) => ({ action: 'room.message.post', payload: { body: b.body }, anchor: '#h-thread' }));
  roomPost('/cases/:id/room/agenda', (b) => ({ action: 'room.agenda.add', payload: { body: b.body }, anchor: '#h-agenda' }));
  roomPost('/cases/:id/room/agenda/:itemId/resolve', (_b, p) => ({ action: 'room.agenda.resolve', payload: { agendaItemId: p.itemId }, anchor: '#h-agenda' }));
  roomPost('/cases/:id/room/notes', (b) => ({ action: 'room.note.add', payload: { body: b.body }, anchor: '#h-notes' }));
  roomPost('/cases/:id/room/participants/:userId/revoke', (b, p) => ({ action: 'room.participant.revoke', payload: { userId: p.userId, reason: b.reason }, info: 'Participant revoked.' }));
  roomPost('/cases/:id/room/close', (b) => ({ action: 'room.close', payload: { reason: b.reason }, info: 'Discussion closed.' }));

  app.post('/cases/:id/cancel', async (req, reply) => {
    const id = (req.params as any).id as string;
    if (!req.actor) return sendHtml(reply, views.notFoundPage({ actor: null, can: null, clock: null, path: '' }), 404);
    const b = (req.body ?? {}) as any;
    try {
      await apply(db, { caseId: id, action: 'case.cancel', actor: identity(req.actor), expectedVersion: b.expectedVersion, payload: { reason: b.reason } });
      return reply.redirect(`/cases/${encodeURIComponent(id)}`, 303);
    } catch (e) {
      if (e instanceof EngineError && e.status !== 404) return reply.redirect(`/cases/${encodeURIComponent(id)}?msg=${encodeURIComponent(e.message)}`, 303);
      return pageError(req, reply, e);
    }
  });

  // ---------- Organization console ----------
  app.get('/org', async (req, reply) => {
    const a = requirePage(req, reply); if (!a) return;
    if (!canGlobal(a).revokeMembers) await auditDeniedRead(db, identity(a), 'org.members.view', 'organization', a.orgId, 403);
    if (!canGlobal(a).revokeMembers) return sendHtml(reply, views.errorPage(await ctx(req), 403, 'Only an organization admin can open the organization console.'), 403);
    const q = req.query as any;
    sendHtml(reply, views.orgPage(await ctx(req), await reads.orgMembers(db, a), typeof q.msg === 'string' ? q.msg.slice(0, 200) : undefined, q.done === '1' ? 'Membership revoked.' : undefined));
  });
  app.post('/org/members/:membershipId/revoke', async (req, reply) => {
    const a = requirePage(req, reply); if (!a) return;
    const b = (req.body ?? {}) as any;
    try {
      await apply(db, { action: 'membership.revoke', actor: identity(a), expectedVersion: b.expectedVersion,
        payload: { membershipId: (req.params as any).membershipId, reason: b.reason } });
      return reply.redirect('/org?done=1', 303);
    } catch (e) {
      if (e instanceof EngineError && e.status !== 404) return reply.redirect(`/org?msg=${encodeURIComponent(e.message)}`, 303);
      return pageError(req, reply, e);
    }
  });

  // ---------- Control tower ----------
  const towerGuard = async (req: FastifyRequest, reply: FastifyReply): Promise<Actor | null> => {
    const a = requirePage(req, reply); if (!a) return null;
    if (!a.grants.includes('tower.view')) { await auditDeniedRead(db, identity(a), 'tower.view', 'tower', null); sendHtml(reply, views.notFoundPage(await ctx(req)), 404); return null; }
    return a;
  };
  app.get('/tower', async (req, reply) => {
    if (!(await towerGuard(req, reply))) return;
    const audit = await reads.towerAudit(db);
    const msg = (req.query as any).msg;
    const c = await ctx(req); const cases = await reads.towerCases(db);
    const fresh = cases.length === 0 && !!c.clock && c.clock.day === 0 && c.clock.time < '14:00';
    sendHtml(reply, views.towerPage(c, cases, audit.deniedCount, audit.events.slice(0, 8), typeof msg === 'string' ? msg.slice(0, 200) : undefined,
      { sample: c.can?.loadSample ? views2.sampleForm(c, fresh) : undefined, orgs: c.can?.orgStatus ? views2.orgsCard(await m2.towerOrgs(db)) : undefined,
        jarvis: views5.towerCard(await m5.towerJarvis(db), !!c.can?.pauseJarvis) }));
  });
  app.get('/tower/audit', async (req, reply) => {
    if (!(await towerGuard(req, reply))) return;
    const audit = await reads.towerAudit(db);
    const clock = await db.tx((tx) => tx.query('SELECT epoch FROM demo_clock WHERE id = 1'));
    const epoch = new Date(clock[0].epoch);
    const events = audit.events.map((e) => ({ ...e, atLabel: reads.clockLabel(epoch, new Date(e.at)).label }));
    sendHtml(reply, views.towerAuditPage(await ctx(req), events, audit.deniedCount));
  });
  app.post('/tower/clock', async (req, reply) => {
    const a = requirePage(req, reply); if (!a) return;
    const b = (req.body ?? {}) as any;
    try {
      await apply(db, { action: 'clock.advance', actor: identity(a), expectedVersion: b.expectedVersion, payload: { hours: /^\d+$/.test(String(b.hours ?? '')) ? Number(b.hours) : b.hours } });
      return reply.redirect('/tower', 303);
    } catch (e) {
      if (e instanceof EngineError && e.status !== 404 && a.grants.includes('tower.view')) return reply.redirect(`/tower?msg=${encodeURIComponent(e.message)}`, 303);
      return pageError(req, reply, e);
    }
  });
  app.post('/tower/jarvis', async (req, reply) => {
    const a = requirePage(req, reply); if (!a) return;
    try {
      await apply(db, { action: (req.body as any)?.do === 'resume' ? 'jarvis.resume' : 'jarvis.pause', actor: identity(a), payload: {} });
      return reply.redirect('/tower', 303);
    } catch (e) {
      if (e instanceof EngineError && e.status !== 404 && a.grants.includes('tower.view')) return reply.redirect(`/tower?msg=${encodeURIComponent(e.message)}`, 303);
      return pageError(req, reply, e);
    }
  });
  app.post('/tower/sample', async (req, reply) => {
    const a = requirePage(req, reply); if (!a) return;
    try { const r = await loadSample(db, identity(a)); return reply.redirect(`/tower?msg=${encodeURIComponent(`Sample story loaded: ${r.caseId}. Sign in as Ana, Ben or Cara to see it.`)}`, 303); } catch (e) {
      if (e instanceof EngineError && e.status !== 404 && a.grants.includes('tower.view')) return reply.redirect(`/tower?msg=${encodeURIComponent(e.message)}`, 303);
      return pageError(req, reply, e);
    }
  });
  app.post('/tower/orgs/:orgId/status', async (req, reply) => {
    const a = requirePage(req, reply); if (!a) return;
    const b = (req.body ?? {}) as any;
    try {
      await apply(db, { action: b.do === 'reinstate' ? 'org.reinstate' : 'org.suspend', actor: identity(a), payload: { orgId: (req.params as any).orgId, reason: b.reason } });
      return reply.redirect('/tower', 303);
    } catch (e) {
      if (e instanceof EngineError && e.status !== 404 && a.grants.includes('tower.view')) return reply.redirect(`/tower?msg=${encodeURIComponent(e.message)}`, 303);
      return pageError(req, reply, e);
    }
  });
  app.post('/tower/reset', async (req, reply) => {
    const a = requirePage(req, reply); if (!a) return;
    try { await resetDemo(db, identity(a)); } catch (e) { return pageError(req, reply, e); }
    // The reset rebuilt the seed with the same ids, so Priya stays signed in.
    return reply.redirect('/tower', 303);
  });

  async function pageError(req: FastifyRequest, reply: FastifyReply, e: unknown) {
    if (e instanceof EngineError) {
      if (e.status === 404) return sendHtml(reply, views.notFoundPage(await ctx(req)), 404);
      return sendHtml(reply, views.errorPage(await ctx(req), e.status, e.message), e.status);
    }
    throw e;
  }

  // ---------- JSON API ----------
  app.register(async (api) => {
    api.addHook('preHandler', async (req, reply) => { if (!req.actor) return notFoundJson(reply); });

    api.get('/me', async (req) => {
      const a = req.actor!;
      return {
        user: { id: a.userId, personaKey: a.personaKey, name: a.name },
        org: { id: a.orgId, letter: a.orgLetter, name: a.orgName, kind: a.orgKind },
        membership: { id: a.membershipId, title: a.membershipTitle, permissions: a.permissions, status: a.membershipStatus },
        platformGrants: a.grants, can: canGlobal(a),
      };
    });
    api.get('/clock', async () => reads.readClock(db));
    const pick = (c: reads.CaseView) => ({ id: c.id, status: c.status, responsible: c.responsible, nextAction: c.nextAction, deadline: c.deadline, version: c.version, gaps: c.gaps });
    api.get('/cases', async (req) => ({ cases: [...(await reads.listCases(db, req.actor!)), ...(await m2.supplierCases(db, req.actor!))].map(pick) }));
    api.get('/cases/:id', async (req, reply) => {
      const id = (req.params as any).id as string;
      const found = await reads.getCase(db, req.actor!, id);
      if (found) {
        const rfq = (await m2.buyerRequest(db, req.actor!, id)).rfq;
        return { case: pick(found.c), can: canCase(req.actor!, found.c.status, found.assignmentPerms, { beforeDeadline: rfq?.beforeDeadline, beforeDecideBy: rfq?.beforeDecideBy }) };
      }
      const s = await m2.supplierCase(db, req.actor!, id);
      if (s) return { case: pick(s.c), role: 'supplier', can: canQuote(req.actor!, s.perms, s.state) };
      await auditDeniedRead(db, identity(req.actor!), 'case.view', 'case', id); return notFoundJson(reply);
    });
    api.get('/cases/:id/audit', async (req, reply) => {
      const id = (req.params as any).id as string;
      if (!(await caseSeen(req.actor!, id))) { await auditDeniedRead(db, identity(req.actor!), 'case.audit.view', 'case', id); return notFoundJson(reply); }
      return { events: await reads.caseAudit(db, req.actor!, id) };
    });
    api.get('/cases/:id/events', async (req, reply) => {
      const id = (req.params as any).id as string;
      if (!(await caseSeen(req.actor!, id))) { await auditDeniedRead(db, identity(req.actor!), 'case.events.view', 'case', id); return notFoundJson(reply); }
      return { events: await reads.caseEvents(db, req.actor!, id) };
    });
    // m2: the request and the quotes. A supplier gets only its own slice; anything hidden is 404.
    api.get('/cases/:id/rfq', async (req, reply) => {
      const id = (req.params as any).id as string;
      if (await reads.getCase(db, req.actor!, id)) {
        const r = await m2.buyerRequest(db, req.actor!, id);
        return { rfq: r.rfq, draftInvitees: r.draftInvitees,
          invitations: r.invitations.map((i) => ({ id: i.id, supplierOrgId: i.supplierOrgId, supplier: i.supplier, status: i.status, label: i.label, version: i.version, revokeReason: i.revokeReason })) };
      }
      const s = await m2.supplierCase(db, req.actor!, id);
      if (s) return { rfq: s.rfq, invitation: s.invitation };
      await auditDeniedRead(db, identity(req.actor!), 'rfq.view', 'case', id); return notFoundJson(reply);
    });
    api.get('/cases/:id/quotes', async (req, reply) => {
      const id = (req.params as any).id as string;
      if (await reads.getCase(db, req.actor!, id)) {
        const r = await m2.buyerRequest(db, req.actor!, id);
        return { quotes: r.invitations.filter((i) => i.quote).map((i) => ({ ...i.quote!, supplier: i.supplier, invitationId: i.id, invitationStatus: i.status, label: i.label })) };
      }
      const s = await m2.supplierCase(db, req.actor!, id);
      if (s) return { quotes: s.quote ? [s.quote] : [] };
      await auditDeniedRead(db, identity(req.actor!), 'quotes.view', 'case', id); return notFoundJson(reply);
    });
    const byId = (path: string, kind: string, read: (a: Actor, id: string) => Promise<unknown>) => api.get(path, async (req, reply) => {
      const id = (req.params as any).id as string;
      const hit = /^[0-9a-f-]{36}$/i.test(id) ? await read(req.actor!, id) : null;
      if (!hit) { await auditDeniedRead(db, identity(req.actor!), `${kind}.view`, kind, id); return notFoundJson(reply); }
      return { [kind]: hit };
    });
    byId('/quotes/:id', 'quote', (a, id) => m2.quoteById(db, a, id));
    byId('/revisions/:id', 'revision', (a, id) => m2.revisionById(db, a, id));
    byId('/gaps/:id', 'gap', (a, id) => m2.gapById(db, a, id));
    byId('/snapshots/:id', 'snapshot', (a, id) => m2.snapshotById(db, a, id));
    // m3: the live comparison, for the buyer only. A supplier never has one (404).
    api.get('/cases/:id/comparison', async (req, reply) => {
      const id = (req.params as any).id as string;
      if (await reads.getCase(db, req.actor!, id)) return (await m2.buyerRequest(db, req.actor!, id)).comparison;
      await auditDeniedRead(db, identity(req.actor!), 'comparison.view', 'case', id); return notFoundJson(reply);
    });
    // m4: the room, for its active participants only (anyone else: 404).
    api.get('/cases/:id/room', async (req, reply) => {
      const id = (req.params as any).id as string;
      const room = await m4.roomView(db, req.actor!, id);
      if (!room) { await auditDeniedRead(db, identity(req.actor!), 'room.view', 'room', id); return notFoundJson(reply); }
      const { perms, ...view } = room;
      return { room: view, can: canRoom(req.actor!, room.status, perms) };
    });
    // m5: JARVIS on a case (the reader's own tasks; a reviewer's own drafts), one task by id, previews, operator counts.
    api.get('/cases/:id/jarvis', async (req, reply) => {
      const id = (req.params as any).id as string;
      const side = (await reads.getCase(db, req.actor!, id)) ? 'buyer' : (await m2.supplierCase(db, req.actor!, id)) ? 'supplier' : null;
      if (!side) { await auditDeniedRead(db, identity(req.actor!), 'jarvis.view', 'case', id); return notFoundJson(reply); }
      return { jarvis: await m5.jarvisCase(db, req.actor!, id, side) };
    });
    byId('/jarvis/tasks/:id', 'task', (a, id) => m5.taskById(db, a, id));
    api.get('/jarvis/queue', async (req) => m5.deskJarvis(db, req.actor!));
    api.get('/tower/jarvis', async (req, reply) => {
      if (!req.actor!.grants.includes('tower.view')) { await auditDeniedRead(db, identity(req.actor!), 'tower.view', 'tower', null); return notFoundJson(reply); }
      return { jarvis: await m5.towerJarvis(db) };
    });
    api.get('/tower/orgs', async (req, reply) => {
      if (!req.actor!.grants.includes('tower.view')) { await auditDeniedRead(db, identity(req.actor!), 'tower.view', 'tower', null); return notFoundJson(reply); }
      return { organizations: await m2.towerOrgs(db) };
    });
    api.post('/demo/sample', async (req, reply) => {
      try { return { ok: true, ...(await loadSample(db, identity(req.actor!))) }; } catch (e) {
        if (e instanceof EngineError) return reply.code(e.status).send(e.toJSON());
        throw e;
      }
    });
    api.get('/org/members', async (req, reply) => {
      if (!canGlobal(req.actor!).revokeMembers) await auditDeniedRead(db, identity(req.actor!), 'org.members.view', 'organization', req.actor!.orgId, 403);
      if (!canGlobal(req.actor!).revokeMembers) return reply.code(403).send(new EngineError('forbidden').toJSON());
      return { members: (await reads.orgMembers(db, req.actor!)).map(({ revokeReason, ...m }) => m) };
    });
    api.get('/tower/cases', async (req, reply) => {
      if (!req.actor!.grants.includes('tower.view')) { await auditDeniedRead(db, identity(req.actor!), 'tower.view', 'tower', null); return notFoundJson(reply); }
      return { cases: await reads.towerCases(db) };
    });
    api.get('/tower/audit', async (req, reply) => {
      if (!req.actor!.grants.includes('tower.view')) { await auditDeniedRead(db, identity(req.actor!), 'tower.view', 'tower', null); return notFoundJson(reply); }
      return reads.towerAudit(db);
    });
    api.post('/actions', async (req, reply) => {
      const b = (req.body && typeof req.body === 'object' ? req.body : {}) as any;
      const r: ApplyRequest = {
        action: typeof b.action === 'string' ? b.action : '', caseId: b.caseId ?? null, actor: identity(req.actor!),
        expectedVersion: b.expectedVersion ?? null, payload: b.payload ?? {}, idempotencyKey: b.idempotencyKey ?? null,
      };
      try { return await apply(db, r); } catch (e) {
        if (e instanceof EngineError) return reply.code(e.status).send(e.toJSON());
        throw e;
      }
    });
    api.post('/demo/reset', async (req, reply) => {
      try { await resetDemo(db, identity(req.actor!)); return { ok: true }; } catch (e) {
        if (e instanceof EngineError) return reply.code(e.status).send(e.toJSON());
        throw e;
      }
    });
  }, { prefix: '/api' });

  // ---------- The JARVIS worker's only door: token, no cookie, no access to /api or pages ----------
  app.register(async (svc) => {
    svc.addHook('preHandler', async (req, reply) => {
      const h = req.headers.authorization; const token = typeof h === 'string' && h.startsWith('Bearer ') ? h.slice(7) : undefined;
      if (!(await serviceAuth(db, token, jarvisHash))) return reply.code(401).send({ error: { status: 401, code: 'unauthorized', message: 'Unauthorized' } });
    });
    const run = async (reply: FastifyReply, fn: () => Promise<unknown>) => {
      try { return await fn(); } catch (e) {
        if (e instanceof ServiceError) return reply.code(e.status).send({ error: { status: e.status, code: e.code, message: e.message } });
        throw e;
      }
    };
    svc.get('/events', async (_req, reply) => run(reply, () => servicePoll(db)));
    svc.post('/tasks', async (req, reply) => run(reply, () => servicePropose(db, req.body)));
    svc.post('/events/:seq/ack', async (req, reply) => run(reply, () => serviceAck(db, (req.params as any).seq)));
  }, { prefix: '/jarvis-api' });

  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.startsWith('/api/')) return notFoundJson(reply);
    return sendHtml(reply, views.notFoundPage(await ctx(req)), 404);
  });
  app.setErrorHandler(async (err, req, reply) => {
    if (!opts.logger) { /* keep test output quiet */ } else req.log.error(err);
    const raw = (err as any).statusCode && (err as any).statusCode < 500 ? (err as any).statusCode : 500;
    const status = raw === 400 ? 422 : raw; // malformed input is 422 (BLUEPRINT ch. 5)
    const message = status === 500 ? 'Something went wrong. Nothing was saved.' : 'Invalid request';
    if (req.url.startsWith('/api/') || req.url.startsWith('/jarvis-api/')) return reply.code(status).send({ error: { status, code: status === 500 ? 'internal' : 'invalid_input', message } });
    return sendHtml(reply, views.errorPage({ actor: null, can: null, clock: null, path: '' }, status, message), status);
  });

  return app;
}
