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
import { canGlobal, canCase } from './engine/transitions.js';
import { apply, resetDemo, auditDeniedRead, type ApplyRequest } from './engine/workflow.js';
import { EngineError } from './engine/errors.js';
import * as reads from './reads.js';
import * as views from './web/views.js';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const COOKIE = 'pmgt_session';
const STATIC: Record<string, string> = { 'app.css': 'text/css; charset=utf-8', 'vault.css': 'text/css; charset=utf-8', 'light.js': 'text/javascript; charset=utf-8', 'sunset-waterfront.png': 'image/png' };

declare module 'fastify' {
  interface FastifyRequest { actor: Actor | null; sessionState: 'none' | 'active' | 'ended' }
}

export interface AppOptions { db: Db; cookieSecret: string; logger?: boolean }

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const { db } = opts;
  const app = Fastify({ logger: opts.logger ?? false });
  await app.register(cookie, { secret: opts.cookieSecret });
  await app.register(formbody);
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
    sendHtml(reply, views.deskPage(await ctx(req), await reads.listCases(db, a), randomUUID(), typeof msg === 'string' ? msg.slice(0, 200) : undefined));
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
    const found = await reads.getCase(db, req.actor, id);
    if (!found) { await auditDeniedRead(db, identity(req.actor), 'case.view', 'case', id); return sendHtml(reply, views.notFoundPage(await ctx(req)), 404); }
    const msg = (req.query as any).msg;
    const timeline = await reads.caseAudit(db, req.actor, id);
    sendHtml(reply, views.casePage(await ctx(req), found.c, canCase(req.actor, found.c.status, found.assignmentPerms), timeline, typeof msg === 'string' ? msg.slice(0, 200) : undefined));
  });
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
    sendHtml(reply, views.towerPage(await ctx(req), await reads.towerCases(db), audit.deniedCount, audit.events.slice(0, 8), typeof msg === 'string' ? msg.slice(0, 200) : undefined));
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
    api.get('/cases', async (req) => ({ cases: (await reads.listCases(db, req.actor!)).map(pick) }));
    api.get('/cases/:id', async (req, reply) => {
      const id = (req.params as any).id as string;
      const found = await reads.getCase(db, req.actor!, id);
      if (!found) { await auditDeniedRead(db, identity(req.actor!), 'case.view', 'case', id); return notFoundJson(reply); }
      return { case: pick(found.c), can: canCase(req.actor!, found.c.status, found.assignmentPerms) };
    });
    api.get('/cases/:id/audit', async (req, reply) => {
      const id = (req.params as any).id as string;
      if (!(await reads.getCase(db, req.actor!, id))) { await auditDeniedRead(db, identity(req.actor!), 'case.audit.view', 'case', id); return notFoundJson(reply); }
      return { events: await reads.caseAudit(db, req.actor!, id) };
    });
    api.get('/cases/:id/events', async (req, reply) => {
      const id = (req.params as any).id as string;
      if (!(await reads.getCase(db, req.actor!, id))) { await auditDeniedRead(db, identity(req.actor!), 'case.events.view', 'case', id); return notFoundJson(reply); }
      return { events: await reads.caseEvents(db, req.actor!, id) };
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

  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.startsWith('/api/')) return notFoundJson(reply);
    return sendHtml(reply, views.notFoundPage(await ctx(req)), 404);
  });
  app.setErrorHandler(async (err, req, reply) => {
    if (!opts.logger) { /* keep test output quiet */ } else req.log.error(err);
    const raw = (err as any).statusCode && (err as any).statusCode < 500 ? (err as any).statusCode : 500;
    const status = raw === 400 ? 422 : raw; // malformed input is 422 (BLUEPRINT ch. 5)
    const message = status === 500 ? 'Something went wrong. Nothing was saved.' : 'Invalid request';
    if (req.url.startsWith('/api/')) return reply.code(status).send({ error: { status, code: status === 500 ? 'internal' : 'invalid_input', message } });
    return sendHtml(reply, views.errorPage({ actor: null, can: null, clock: null, path: '' }, status, message), status);
  });

  return app;
}
