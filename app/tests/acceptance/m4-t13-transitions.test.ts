// T13, the m4 rows: each of the seven actions has a generated "allowed" test for the right persona and a "denied" test
// for every other persona and for signed out; the page buttons match can{} (design review part 5.1 T13; 3.1 "one
// transition table drives four things"; 4.1 rows "Open discussion", "Room thread", "Private notes", "Revoke invitation or
// participant"; m4 job file Output T13; contract 2.2 error answers, 8.1 transition table and "Denied", 8.3 `can`, 8.4).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client, type Res } from '../../src/testing.js';
import { ALL_PERSONAS, type Persona, expectError } from './helpers.js';
import { CASE_1, ORG, LOT, act, ok, openCase, playStory, caseVersion, auditCounts } from './m2-helpers.js';
import { REASON, text, comparison, col, correct, count, buyerCase } from './m3-helpers.js';
import { type Story, ROOM_URL, ROOM_API, CLOSE_REASON, REVOKE_REASON, review, gapIds, sendOpen, roomAct, readRoom, openRoom, m4Snapshot, formCount } from './m4-helpers.js';

interface Ctx { t: TestApp; s: Story; snapshotId: string; gaps: string[] }
interface Spec {
  action: string; outboxType: string;
  allowed: Persona[];                       // the personas of contract 8.1 "Who may"
  denied: Partial<Record<Persona, 403>>;    // everyone else is 404
  fresh?: boolean;                          // the allowed test needs its own database (the action ends something)
  send: (x: Ctx, c: Client, p: Persona | null) => Promise<Res>;
  afterAllowed: (x: Ctx, r: Res, p: Persona) => Promise<void>;
}

const openItem = async (t: TestApp) => (await t.sqlAdmin("select id from room_agenda_items where status = 'open' order by seq limit 1"))[0].id as string;

const TABLE: Spec[] = [
  {
    action: 'room.open', outboxType: 'room.opened', allowed: ['ana'], denied: { ben: 403, cara: 403 },
    // every persona aims at C r1 with the current case version, S-1 and all three gaps
    send: (x, c) => sendOpen(x.t, c, { revisionId: x.s.c1.revisionId, snapshotId: x.snapshotId, acknowledgedGaps: x.gaps }),
    afterAllowed: async (x, r) => {
      expect(r.json().result).toMatchObject({ caseId: CASE_1, status: 'Discussion open', revisionId: x.s.c1.revisionId, agendaItems: 3, notSelected: 1 });
      expect(await count(x.t, 'rooms')).toBe(1);
    },
  },
  {
    action: 'room.message.post', outboxType: 'room.message.posted', allowed: ['cara', 'ana'], denied: {},
    send: (_x, c, p) => roomAct(c, 'room.message.post', { body: `synthetic message by ${p}` }),
    afterAllowed: async (x, r, p) => {
      expect(r.json().result).toMatchObject({ caseId: CASE_1, roomId: (await x.t.sqlAdmin('select id from rooms'))[0].id });
      expect(await count(x.t, 'room_messages', 'id = $1 and author_user_id = $2', [r.json().result.messageId, x.t.personas[p].userId])).toBe(1);
    },
  },
  {
    action: 'room.agenda.add', outboxType: 'room.agenda.added', allowed: ['cara', 'ana'], denied: {},
    send: (_x, c, p) => roomAct(c, 'room.agenda.add', { body: `synthetic item by ${p}` }),
    afterAllowed: async (x, r) => {
      expect(await count(x.t, 'room_agenda_items', "id = $1 and status = 'open' and source = 'participant'", [r.json().result.agendaItemId])).toBe(1);
    },
  },
  {
    action: 'room.agenda.resolve', outboxType: 'room.agenda.resolved', allowed: ['cara', 'ana'], denied: {},
    send: async (x, c) => roomAct(c, 'room.agenda.resolve', { agendaItemId: await openItem(x.t) }),
    afterAllowed: async (x, r) => {
      expect(r.json().result.status).toBe('resolved');
      expect(await count(x.t, 'room_agenda_items', "id = $1 and status = 'resolved'", [r.json().result.agendaItemId])).toBe(1);
    },
  },
  {
    action: 'room.note.add', outboxType: 'room.note.added', allowed: ['cara', 'ana'], denied: {},
    send: (_x, c, p) => roomAct(c, 'room.note.add', { body: `synthetic note by ${p}` }),
    afterAllowed: async (x, r, p) => {
      expect(await count(x.t, 'room_notes', 'id = $1 and org_id = $2', [r.json().result.noteId, x.t.personas[p].orgId])).toBe(1);
    },
  },
  {
    action: 'room.participant.revoke', outboxType: 'participant.revoked', allowed: ['ana'], denied: { cara: 403 }, fresh: true,
    // Ana (and every outsider) aims at Cara; Cara aims at Ana
    send: (x, c, p) => roomAct(c, 'room.participant.revoke', { userId: p === 'cara' ? x.t.personas.ana.userId : x.t.personas.cara.userId, reason: REVOKE_REASON }),
    afterAllowed: async (x, r) => {
      expect(r.json().result).toMatchObject({ userId: x.t.personas.cara.userId, status: 'revoked' });
      expect(await count(x.t, 'room_participants', "status = 'revoked'")).toBe(1);
    },
  },
  {
    action: 'room.close', outboxType: 'room.closed', allowed: ['cara', 'ana'], denied: {}, fresh: true,
    send: (_x, c) => roomAct(c, 'room.close', { reason: CLOSE_REASON }),
    afterAllowed: async (x, r) => {
      expect(r.json().result).toMatchObject({ caseId: CASE_1, status: 'Closed' });
      expect((await x.t.sqlAdmin('select status, close_reason from rooms'))[0]).toEqual({ status: 'closed', close_reason: CLOSE_REASON });
      expect((await x.t.sqlAdmin('select status from cases'))[0].status).toBe('Closed');
    },
  },
];

/** The state every test of one action starts from: reviewed (room.open) or the room open with C (the six room actions). */
async function setup(spec: Spec): Promise<Ctx> {
  const t = await createTestApp();
  const s = await playStory(t);
  if (spec.action !== 'room.open') { const room = await openRoom(t, s, 'C'); return { t, s, snapshotId: room.snapshotId, gaps: room.acknowledgedGaps }; }
  return { t, s, snapshotId: await review(t, s.ana), gaps: await gapIds(s.ana, 'C') };
}

describe('T13 m4 transition table: generated allowed and denied tests', () => {
  for (const spec of TABLE) {
    describe(spec.action, () => {
      let x: Ctx;
      beforeAll(async () => { x = await setup(spec); });
      afterAll(async () => { await x.t.close(); });

      for (const p of ALL_PERSONAS.filter((q) => !spec.allowed.includes(q))) {
        const status = spec.denied[p] ?? 404;
        const why = status === 403 ? (spec.action === 'room.open' ? 'a supplier on room.open → 403' : 'the supplier participant on room.participant.revoke → 403') : 'anyone who is not an active participant → 404';
        it(`DENIED: ${p} may not ${spec.action} → ${status}, one denied audit event, no outbox, nothing changed [contract 8.1 "${why}"; 2.2]`, async () => {
          const c = await x.t.as(p);
          const stateBefore = await m4Snapshot(x.t);
          const before = await auditCounts(x.t);
          const r = await spec.send(x, c, p);
          expectError(r, status, status === 404 ? 'not_found' : 'forbidden');
          const after = await auditCounts(x.t);
          expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 0, denied: 1, outbox: 0 });
          const [a] = await x.t.sqlAdmin('select * from audit_events order by id desc limit 1');
          expect([a.action, a.result, a.status_code, a.actor_user_id]).toEqual([spec.action, 'denied', status, x.t.personas[p].userId]);
          expect({ ...(await m4Snapshot(x.t)), audit_events: 0 }).toEqual({ ...stateBefore, audit_events: 0 });
        });
      }

      it(`DENIED: signed out may not ${spec.action} → 404, no outbox, nothing changed [contract 2.2 "not signed in"]`, async () => {
        const stateBefore = await m4Snapshot(x.t);
        expectError(await spec.send(x, x.t.anonymous(), null), 404, 'not_found');
        expect({ ...(await m4Snapshot(x.t)), audit_events: 0 }).toEqual({ ...stateBefore, audit_events: 0 });
      });

      for (const p of spec.allowed) {
        it(`ALLOWED: ${p} may ${spec.action} → 200, one ok \`${spec.action}\` audit event, a "${spec.outboxType}" outbox event, case version + 1 [contract 8.1 "${spec.action}"]`, async () => {
          const own = spec.fresh ? await setup(spec) : x;
          try {
            const c = p === 'ana' ? own.s.ana : await own.t.as(p);
            const v = await caseVersion(own.t);
            const before = await auditCounts(own.t);
            const r = await spec.send(own, c, p);
            expect(r.status, r.body).toBe(200);
            expect(r.json()).toMatchObject({ ok: true, action: spec.action, caseId: CASE_1, caseVersion: v + 1 });
            expect(await caseVersion(own.t)).toBe(v + 1);
            const after = await auditCounts(own.t);
            expect(after.denied - before.denied).toBe(0);
            const audits = await own.t.sqlAdmin('select action, result, actor_user_id, case_id, case_version from audit_events where action = $1 and case_version = $2', [spec.action, v + 1]);
            expect(audits).toEqual([{ action: spec.action, result: 'ok', actor_user_id: own.t.personas[p].userId, case_id: CASE_1, case_version: v + 1 }]);
            expect(await count(own.t, 'outbox_events', 'type = $1 and case_version = $2', [spec.outboxType, v + 1])).toBe(1);
            if (spec.action !== 'room.open') expect({ ok: after.ok - before.ok, outbox: after.outbox - before.outbox }).toEqual({ ok: 1, outbox: 1 });
            await spec.afterAllowed(own, r, p);
          } finally { if (spec.fresh) await own.t.close(); }
        });
      }
    });
  }

  it('DENIED on a Draft case: nobody but Ana is assigned, so Ben and Cara get 404 (not 403) on all seven actions; Ana gets 409 on `room.open` and 404 on the room actions (there is no room) [contract 2.2 "case not visible"; 8.1 "From"]', async () => {
    const t = await createTestApp();
    try {
      const ana = await openCase(t);
      const payload = { revisionId: ORG.D, snapshotId: ORG.D, acknowledgedGaps: [], body: 'synthetic', agendaItemId: ORG.D, userId: t.personas.cara.userId, reason: 'synthetic' };
      for (const p of ['ben', 'cara'] as const) for (const spec of TABLE) {
        expectError(await act(await t.as(p), spec.action, { caseId: CASE_1, expectedVersion: 1, payload }), 404, 'not_found');
      }
      expectError(await act(ana, 'room.open', { caseId: CASE_1, expectedVersion: 1, payload }), 409, 'invalid_state');
      for (const spec of TABLE.slice(1)) expect([404, 409]).toContain((await act(ana, spec.action, { caseId: CASE_1, payload })).status);
      expect(await count(t, 'rooms')).toBe(0);
    } finally { await t.close(); }
  });
});

describe('T13 m4: can{} and the page buttons follow the same table', () => {
  let t: TestApp; let s: Story; let ana: Client; let cara: Client;
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); ana = s.ana; cara = s.cara; });
  afterAll(async () => { await t.close(); });

  const roomForms = (html: string, caraId: string) => ({
    post: formCount(html, `${ROOM_URL}/messages`), addAgenda: formCount(html, `${ROOM_URL}/agenda`), addNote: formCount(html, `${ROOM_URL}/notes`),
    close: formCount(html, `${ROOM_URL}/close`), revokeParticipant: formCount(html, `${ROOM_URL}/participants/${caraId}/revoke`),
    resolveAgenda: (html.match(new RegExp(`action="${ROOM_URL}/agenda/[0-9a-f-]+/resolve"`, 'g')) ?? []).length,
  });

  it('Quotes under review, before a review: `can.openDiscussion` true, but each column shows "… mark this comparison as reviewed first." and no link [job file Task 1; contract 8.3, 8.4 `open-C-blocked`]', async () => {
    expect((await buyerCase(ana)).can.openDiscussion).toBe(true);
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    expect(page).toContain('data-testid="open-B-blocked"');
    expect(page).toContain('data-testid="open-C-blocked"');
    expect(page).not.toMatch(/data-testid="open-[BC]"/);
    expect(page).not.toContain(`/cases/${CASE_1}/discussion/new`);
    expect(text(page)).toContain('To open a discussion with Velmora Metals (C), mark this comparison as reviewed first.');
    expect(text(page)).toContain('To open a discussion with Quillstone Refining (B), mark this comparison as reviewed first.');
  });

  it('Quotes under review, after a review: each selectable column has the link "Open discussion with …" to the confirmation page; `canOpen` true on both columns [job file Task 1; contract 8.3 `canOpen`, 8.4 `open-C`]', async () => {
    await review(t, ana);
    const cmp = await comparison(ana);
    expect(cmp.columns.map((c: any) => [c.letter, c.canOpen])).toEqual([['B', true], ['C', true]]);
    expect((await buyerCase(ana)).can.openDiscussion).toBe(true);
    const page = (await ana.get(`/cases/${CASE_1}`)).body;
    expect(page).toContain('data-testid="open-B"');
    expect(page).toContain('data-testid="open-C"');
    expect(page).not.toMatch(/data-testid="open-[BC]-blocked"/);
    expect(page.replace(/&amp;/g, '&')).toContain(`/cases/${CASE_1}/discussion/new?revision=${s.c1.revisionId}`);
    expect(page.replace(/&amp;/g, '&')).toContain(`/cases/${CASE_1}/discussion/new?revision=${s.b2.revisionId}`);
    expect(text(page)).toContain('Open discussion with Velmora Metals (C)');
    expect(text(page)).toContain('Open discussion with Quillstone Refining (B)');
  });

  it('the suppliers have no `openDiscussion` flag set and no open-discussion link, before the room exists [contract 8.1 "Who may: buyer"; 6.2 "Supplier can{}"]', async () => {
    for (const c of [s.ben, cara]) {
      const can = (await c.get(`/api/cases/${CASE_1}`)).json().can;
      expect(can.openDiscussion ?? false).toBe(false);
      const page = (await c.get(`/cases/${CASE_1}`)).body;
      expect(page).not.toMatch(/data-testid="open-/);
      expect(page).not.toContain('/discussion');
      expect(page).not.toContain('data-testid="room-link"');
    }
  });

  it('Discussion open: `can.openDiscussion` false and no link; Ana\'s room `can{}` has all six flags true and her page one form per flag (three "Mark resolved") [contract 8.3 `can`, 8.4 form routes]', async () => {
    await openRoom(t, s, 'C');
    expect((await buyerCase(ana)).can.openDiscussion).toBe(false);
    const casePage = (await ana.get(`/cases/${CASE_1}`)).body;
    expect(casePage).not.toMatch(/data-testid="open-[BC](-blocked)?"/);
    expect((await readRoom(ana)).can).toEqual({ post: true, addAgenda: true, resolveAgenda: true, addNote: true, close: true, revokeParticipant: true });
    expect(roomForms((await ana.get(ROOM_URL)).body, t.personas.cara.userId)).toEqual({ post: 1, addAgenda: 1, addNote: 1, close: 1, revokeParticipant: 1, resolveAgenda: 3 });
  });

  it('Discussion open: Cara\'s room `can{}` has five flags true and `revokeParticipant` false; her page has no revoke form [contract 8.1 "buyer participant"; 8.3 `can`]', async () => {
    expect((await readRoom(cara)).can).toEqual({ post: true, addAgenda: true, resolveAgenda: true, addNote: true, close: true, revokeParticipant: false });
    const page = (await cara.get(ROOM_URL)).body;
    expect(roomForms(page, t.personas.cara.userId)).toEqual({ post: 1, addAgenda: 1, addNote: 1, close: 1, revokeParticipant: 0, resolveAgenda: 3 });
    expect(page).not.toContain('/room/participants/');
  });

  it('a resolved agenda item loses its "Mark resolved" button on both pages [contract 8.1 "once"]', async () => {
    const first = (await readRoom(ana)).room.agenda[0].id;
    await ok(roomAct(cara, 'room.agenda.resolve', { agendaItemId: first }));
    for (const c of [ana, cara]) {
      const page = (await c.get(ROOM_URL)).body;
      expect(roomForms(page, t.personas.cara.userId).resolveAgenda).toBe(2);
      expect(page).not.toContain(`${ROOM_URL}/agenda/${first}/resolve`);
    }
  });

  it('Closed: every room flag is false for both, the pages have no room form and show `room-closed`; `can.openDiscussion` stays false [contract 8.1 "after room.close every room action → 409"; 8.4 `room-closed`]', async () => {
    await ok(roomAct(ana, 'room.close', { reason: CLOSE_REASON }));
    for (const c of [ana, cara]) {
      expect((await readRoom(c)).can).toEqual({ post: false, addAgenda: false, resolveAgenda: false, addNote: false, close: false, revokeParticipant: false });
      const page = (await c.get(ROOM_URL)).body;
      expect(page).toContain('data-testid="room-closed"');
      expect(roomForms(page, t.personas.cara.userId)).toEqual({ post: 0, addAgenda: 0, addNote: 0, close: 0, revokeParticipant: 0, resolveAgenda: 0 });
    }
    expect((await buyerCase(ana)).can.openDiscussion).toBe(false);
    expect((await ana.get(`/cases/${CASE_1}`)).body).not.toMatch(/data-testid="open-[BC](-blocked)?"/);
  });
});

describe('T13 m4: `can.openDiscussion` in the other states', () => {
  it('Draft and Request issued: false, and no open-discussion marker on the page [contract 8.3 "true in the three review states"]', async () => {
    const t = await createTestApp();
    try {
      const ana = await openCase(t);
      expect((await buyerCase(ana)).can.openDiscussion).toBe(false);
      await ok(act(ana, 'rfq.publish', { caseId: CASE_1, expectedVersion: 1, payload: { ...LOT, invitees: [ORG.B, ORG.C] } }));
      expect((await buyerCase(ana)).can.openDiscussion).toBe(false);
      expect((await ana.get(`/cases/${CASE_1}`)).body).not.toMatch(/data-testid="open-/);
    } finally { await t.close(); }
  });

  it('Correction requested: true; the returned column has no link (`canOpen: false`), the other one has [contract 8.1 "From"; 8.3 `canOpen`]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await ok(correct(t, s.ana, s.c1.revisionId, REASON));
      await review(t, s.ana);
      expect((await buyerCase(s.ana)).can.openDiscussion).toBe(true);
      const cmp = await comparison(s.ana);
      expect([col(cmp, 'B').canOpen, col(cmp, 'C').canOpen]).toEqual([true, false]);
      const page = (await s.ana.get(`/cases/${CASE_1}`)).body;
      expect(page).toContain('data-testid="open-B"');
      expect(page).not.toContain('data-testid="open-C"');
      expect(page.replace(/&amp;/g, '&')).not.toContain(`discussion/new?revision=${s.c1.revisionId}`);
    } finally { await t.close(); }
  });

  it('the room API of a case without a room answers 404 for the buyer too [contract 8.3]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      expectError(await s.ana.get(ROOM_API), 404, 'not_found');
      expect((await s.ana.get(ROOM_URL)).status).toBe(404);
    } finally { await t.close(); }
  });
});
