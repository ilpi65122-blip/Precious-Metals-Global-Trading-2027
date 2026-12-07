// What a successful `room.open` does (design review 3.4 "Step 5" and "After the room opens, Ben's ribbon reads …"; 4.2
// "Discussion open", quote `selected` / `not_selected`; 4.3 transaction steps 5 and 6; 4.4 `room.opened`,
// `quote.not_selected`, `gap.acknowledged`; m4 job file Task 3, 5, 6, 7; contract 8.1 Effect and Results, 8.2, 8.3).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, ORG, B_R1, B_R2, C_FULL, act, ok, playStory, supplierAct, buyerAct, caseVersion, moveClockTo, expectOneDenied } from './m2-helpers.js';
import { REASON, text, ribbonOf, comparison, col, count, buyerCase } from './m3-helpers.js';
import { type Story, ROOM_URL, review, gapIds, sendOpen, openRoom, readRoom, expectNoWrite } from './m4-helpers.js';

describe('room.open on C r1 (B r2 is the other live quote)', () => {
  let t: TestApp; let s: Story; let res: any; let v0 = 0; let outboxBefore = 0; let auditBefore = 0;
  beforeAll(async () => { t = await createTestApp(); s = await playStory(t); });
  afterAll(async () => { await t.close(); });

  it('answers `{ caseId, status: "Discussion open", roomId, quoteId, revisionId, snapshotId, agendaItems: 3, notSelected: 1 }` and case version + 1 [contract 8.1 Results]', async () => {
    const snapshotId = await review(t, s.ana);
    const gaps = await gapIds(s.ana, 'C');
    v0 = await caseVersion(t);
    outboxBefore = await count(t, 'outbox_events'); auditBefore = await count(t, 'audit_events');
    const r = await sendOpen(t, s.ana, { revisionId: s.c1.revisionId, snapshotId, acknowledgedGaps: gaps });
    expect(r.status, r.body).toBe(200);
    res = r.json();
    expect(res).toMatchObject({ ok: true, action: 'room.open', caseId: CASE_1, caseVersion: v0 + 1 });
    expect(res.result).toMatchObject({ caseId: CASE_1, status: 'Discussion open', quoteId: s.c1.quoteId, revisionId: s.c1.revisionId, snapshotId, agendaItems: 3, notSelected: 1 });
    expect(res.result.roomId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await caseVersion(t)).toBe(v0 + 1);
  });

  it('one `rooms` row for the request, with the selected revision, the snapshot and the two organizations [4.3 "One room per RFQ"; data model `rooms`]', async () => {
    const rows = await t.sqlAdmin('select id, case_id, quote_id, selected_revision_id, snapshot_id, buyer_org_id, supplier_org_id, status from rooms');
    expect(rows).toEqual([{ id: res.result.roomId, case_id: CASE_1, quote_id: s.c1.quoteId, selected_revision_id: s.c1.revisionId, snapshot_id: res.result.snapshotId, buyer_org_id: ORG.A, supplier_org_id: ORG.C, status: 'open' }]);
  });

  it('two participants, people not organizations: Ana, and Cara who submitted the revision [4.1 "Room thread: participant"; job file "Participants are two people"; contract 8.1 Effect]', async () => {
    const rows = await t.sqlAdmin('select user_id, org_id, status from room_participants order by user_id');
    expect(rows).toEqual([
      { user_id: t.personas.ana.userId, org_id: ORG.A, status: 'active' },
      { user_id: t.personas.cara.userId, org_id: ORG.C, status: 'active' },
    ]);
    expect((await readRoom(s.ana)).room.participants.map((p: any) => [p.name, p.status, p.you, p.canBeRevoked])).toEqual([['Ana (A)', 'active', true, false], ['Cara (C)', 'active', false, true]]);
  });

  it('the quote is `selected`, the other live quote `not_selected` [4.2 "under_review ──buyer opens discussion──▶ selected (others ──▶ not_selected)"]', async () => {
    expect(await t.sqlAdmin('select supplier_org_id, status from quotes order by supplier_org_id')).toEqual([
      { supplier_org_id: ORG.B, status: 'not_selected' }, { supplier_org_id: ORG.C, status: 'selected' },
    ]);
  });

  it('both invitations are `closed` and the request is `closed_selected` [4.3 transaction step 5; contract 8.1 Effect]', async () => {
    expect((await t.sqlAdmin('select status from invitations')).map((i: any) => i.status)).toEqual(['closed', 'closed']);
    expect((await t.sqlAdmin('select status from rfqs')).map((r: any) => r.status)).toEqual(['closed_selected']);
  });

  it('buyer\'s view: "Discussion open", responsible "Ana (A) and Cara (C)", next "Discuss; close with a reason", no deadline, gaps 0; the ribbon of the job file [job file Task 3; contract 8.2]', async () => {
    expect((await buyerCase(s.ana)).case).toEqual({ id: CASE_1, status: 'Discussion open', responsible: 'Ana (A) and Cara (C)', nextAction: 'Discuss; close with a reason', deadline: null, version: v0 + 1, gaps: 0 });
    const want = `PMGT-2027-001 · Discussion open · Ana (A) and Cara (C) · Discuss; close with a reason · — · v${v0 + 1} · gaps 0`;
    expect(ribbonOf((await s.ana.get(`/cases/${CASE_1}`)).body)).toContain(want);
    expect(ribbonOf((await s.ana.get(ROOM_URL)).body)).toContain(want);
  });

  it('the control tower shows the same status and responsible names [contract 8.2 "(and control tower)"]', async () => {
    expect((await (await t.as('priya')).get('/api/tower/cases')).json().cases[0]).toMatchObject({ caseId: CASE_1, status: 'Discussion open', responsible: 'Ana (A) and Cara (C)', deadline: null, gaps: 0, version: v0 + 1 });
  });

  it('selected supplier\'s view: `Discussion open · Ana (buyer) and Cara (you) · Discuss; close with a reason`, with "Go to the room" [job file Task 5; contract 8.2, 8.4 `room-link`]', async () => {
    const c = (await s.cara.get(`/api/cases/${CASE_1}`)).json();
    expect(c.role).toBe('supplier');
    expect(c.case).toMatchObject({ status: 'Discussion open', responsible: 'Ana (buyer) and Cara (you)', nextAction: 'Discuss; close with a reason', deadline: null, gaps: 0 });
    expect(c.can).toMatchObject({ submit: false, revise: false, withdraw: false });
    const page = (await s.cara.get(`/cases/${CASE_1}`)).body;
    expect(ribbonOf(page)).toContain('Discussion open · Ana (buyer) and Cara (you) · Discuss; close with a reason');
    expect(page).toContain('data-testid="room-link"');
    expect(page).toContain(`href="${ROOM_URL}"`);
    expect(text(page)).toContain('Go to the room');
    expect(text(page)).toContain('Selected for the discussion');
  });

  it('not-selected supplier\'s view: `PMGT-2027-001 · Not selected · — · none` and the sentence of the job file; no room link [job file Task 6; design 3.4; contract 8.2, 8.4]', async () => {
    const c = (await s.ben.get(`/api/cases/${CASE_1}`)).json();
    expect(c.case).toMatchObject({ status: 'Not selected', responsible: '—', nextAction: 'none', deadline: null, gaps: 0 });
    expect(c.can).toMatchObject({ submit: false, revise: false, withdraw: false });
    expect((await s.ben.get('/api/cases')).json().cases.map((x: any) => x.status)).toEqual(['Not selected']);
    const page = (await s.ben.get(`/cases/${CASE_1}`)).body;
    expect(ribbonOf(page)).toContain('PMGT-2027-001 · Not selected · — · none');
    expect(text(page)).toContain('Closed by the buyer · Not selected. You are not told who was selected, or at what price.');
    expect(page).not.toContain('data-testid="room-link"');
    expect(page).not.toContain(ROOM_URL);
  });

  it('events of the one transaction: one `room.opened`, three `gap.acknowledged`, one `quote.not_selected`, all at the new case version; exactly one `room.open` audit event [4.3 step 6; 4.4; contract 8.1 Outbox type]', async () => {
    const rows = await t.sqlAdmin('select type, case_id, case_version, supplier_org_id, payload from outbox_events order by seq');
    const added = rows.slice(outboxBefore);
    expect(added.map((o: any) => o.type).sort()).toEqual(['gap.acknowledged', 'gap.acknowledged', 'gap.acknowledged', 'quote.not_selected', 'room.opened']);
    expect(added.every((o: any) => o.case_id === CASE_1 && o.case_version === v0 + 1)).toBe(true);
    const audits = (await t.sqlAdmin('select action, result, actor_user_id, case_version from audit_events order by id')).slice(auditBefore);
    expect(audits.filter((a: any) => a.action === 'room.open')).toEqual([{ action: 'room.open', result: 'ok', actor_user_id: t.personas.ana.userId, case_version: v0 + 1 }]);
    expect(audits.every((a: any) => a.result === 'ok')).toBe(true);
  });

  it('`quote.not_selected` is about B only and its payload is `{}`: no winner, no price [4.4 "that supplier: Not selected (no winner, no price)"; contract 8.1]', async () => {
    const rows = await t.sqlAdmin("select supplier_org_id, payload, target_id from outbox_events where type = 'quote.not_selected'");
    expect(rows).toEqual([{ supplier_org_id: ORG.B, payload: {}, target_id: s.b2.quoteId }]);
  });

  it('who reads which event: Cara `room.opened` and the three `gap.acknowledged`, never `quote.not_selected`; Ben only `quote.not_selected`; Ana all of them [contract 8.1 Outbox type]', async () => {
    const types = async (c: any) => (await c.get(`/api/cases/${CASE_1}/events`)).json().events.filter((e: any) => e.caseVersion === v0 + 1).map((e: any) => e.type).sort();
    expect(await types(s.cara)).toEqual(['gap.acknowledged', 'gap.acknowledged', 'gap.acknowledged', 'room.opened']);
    expect(await types(s.ben)).toEqual(['quote.not_selected']);
    expect(await types(s.ana)).toEqual(['gap.acknowledged', 'gap.acknowledged', 'gap.acknowledged', 'quote.not_selected', 'room.opened']);
  });

  it('the comparison is read-only: `discussion` names the room, the supplier and S-1; columns read "selected for the discussion" and "no · Not selected"; nothing can be opened or returned [contract 8.3]', async () => {
    const cmp = await comparison(s.ana);
    expect(cmp.discussion).toEqual({ roomId: res.result.roomId, status: 'open', supplier: 'Velmora Metals (C)', snapshot: 'S-1' });
    expect(col(cmp, 'C')).toMatchObject({ selectable: 'selected for the discussion', canOpen: false, canReturn: false });
    expect(col(cmp, 'B')).toMatchObject({ selectable: 'no · Not selected', canOpen: false, canReturn: false });
    const quotes = (await s.ana.get(`/api/cases/${CASE_1}/quotes`)).json().quotes;
    expect(quotes.map((q: any) => q.label).sort()).toEqual(['Not selected', 'Selected for the discussion']);
    const page = (await s.ana.get(`/cases/${CASE_1}`)).body;
    expect(text(page)).toContain('Discussion open with Velmora Metals (C), opened on snapshot S-1. This comparison is read-only.');
    expect(page).not.toMatch(/data-testid="open-[BC]"/);
  });

  it('the room read for Ana: side `buyer`, snapshot "S-1", the selected revision C r1 as submitted, empty thread and notes [contract 8.3 `room`]', async () => {
    const { room } = await readRoom(s.ana);
    expect(room).toMatchObject({ id: res.result.roomId, caseId: CASE_1, status: 'open', side: 'buyer', buyer: 'Ardent Vale Bullion (A)', supplier: 'Velmora Metals (C)', rfqNumber: 'RFQ-0001', openedAt: 'D1 11:30', closedAt: null, closedBy: null, closeReason: null, snapshot: 'S-1', messages: [], notes: [] });
    expect(room.selected).toEqual({ revisionId: s.c1.revisionId, revisionNo: 1, currency: 'SYN', priceBasis: 'per fine gram', unitPrice: '49.70', goodsTotal: '49650.30', freight: null, insurance: null, taxStatus: null, knownTotal: null, validUntil: 'D2 12:00' });
  });

  for (const who of ['ben', 'cara'] as const) {
    it(`afterwards ${who} cannot submit, revise or withdraw → each 409, nothing written [contract 8.1 Effect "invitations closed, the request closed_selected"; 6.3 "The request is not open"]`, async () => {
      for (const [action, payload] of [['quote.submit', who === 'ben' ? B_R1 : C_FULL], ['quote.revise', who === 'ben' ? B_R2 : C_FULL], ['quote.withdraw', {}]] as const) {
        await expectNoWrite(t, () => expectOneDenied(t, () => supplierAct(s[who], action, payload as any), 409));
      }
    });
  }

  it('afterwards Ana cannot invite, revoke an invitation, cancel the request or the case, snapshot or request a correction → each 409 `invalid_state`, nothing written [contract 8.1 "From"; 8.3 "the comparison is then read-only"]', async () => {
    for (const [action, payload] of [
      ['invitation.add', { supplierOrgId: ORG.D }], ['invitation.revoke', { invitationId: s.invB, reason: 'synthetic reason' }], ['rfq.cancel', { reason: 'synthetic reason' }],
      ['case.cancel', { reason: 'synthetic reason' }], ['comparison.snapshot', {}], ['correction.request', { revisionId: s.c1.revisionId, reason: REASON }],
    ] as const) {
      await expectNoWrite(t, () => expectOneDenied(t, () => buyerAct(t, s.ana, action, payload), 409, undefined, 'invalid_state'));
    }
  });

  it('her `can{}` has every request and comparison flag false, and the case page has no form for them [contract 8 "one more flag"; 2.1 "also drives the buttons"]', async () => {
    expect((await buyerCase(s.ana)).can).toEqual({ cancel: false, saveRfq: false, publishRfq: false, invite: false, revokeInvitation: false, cancelRfq: false, snapshot: false, requestCorrection: false, openDiscussion: false, askJarvis: false, decideDraft: false }); // m5 adds the last two flags
    const page = (await s.ana.get(`/cases/${CASE_1}`)).body;
    expect(page).not.toMatch(/action="\/cases\/PMGT-2027-001\/(invitations|rfq|rfq\/cancel|cancel|comparison\/review|corrections|discussion)[^"]*"/);
  });
});

describe('room.open: the other quote keeps its own end state', () => {
  it('a withdrawn other quote stays `withdrawn`: `notSelected: 0`, no `quote.not_selected` event, Ben reads "Quote withdrawn" [contract 8.1 "every other live quote"; 8.2]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await ok(supplierAct(s.ben, 'quote.withdraw', {}));
      const room = await openRoom(t, s, 'C');
      expect(room.notSelected).toBe(0);
      expect((await t.sqlAdmin('select status from quotes where id = $1', [s.b2.quoteId]))[0].status).toBe('withdrawn');
      expect(await count(t, 'outbox_events', "type = 'quote.not_selected'")).toBe(0);
      expect((await s.ben.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Quote withdrawn');
    } finally { await t.close(); }
  });

  it('an expired other quote stays `expired`: opening B r2 after D2 12:00 leaves C `expired`, Cara reads "Quote expired", no agenda item [contract 8.2 "keeps that status"]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await moveClockTo(t, 'D2 12:00');
      const room = await openRoom(t, s, 'B');
      expect(room).toMatchObject({ notSelected: 0, agendaItems: 0 });
      expect((await t.sqlAdmin('select status from quotes where id = $1', [s.c1.quoteId]))[0].status).toBe('expired');
      expect(await count(t, 'outbox_events', "type = 'quote.not_selected'")).toBe(0);
      expect((await s.cara.get(`/api/cases/${CASE_1}`)).json().case.status).toBe('Quote expired');
      expect((await buyerCase(s.ana)).case.responsible).toBe('Ana (A) and Ben (B)');
    } finally { await t.close(); }
  });

  it('a supplier that never quoted reads "Request closed" and gets no `quote.not_selected` [contract 8.2]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t, { cara: false });
      const room = await openRoom(t, s, 'B');
      expect(room.notSelected).toBe(0);
      expect((await s.cara.get(`/api/cases/${CASE_1}`)).json().case).toMatchObject({ status: 'Request closed', responsible: '—', nextAction: 'none' });
      expect((await s.cara.get(`/api/cases/${CASE_1}/room`)).status).toBe(404);
      expect((await t.sqlAdmin('select status from invitations')).map((i: any) => i.status)).toEqual(['closed', 'closed']);
    } finally { await t.close(); }
  });

  it('a revoked invitation stays `revoked` (not `closed`) and its supplier still gets 404 [contract 8.1 "invitations active/quoted → closed"; 6.3]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await ok(buyerAct(t, s.ana, 'invitation.revoke', { invitationId: s.invC, reason: 'synthetic reason' }));
      const room = await openRoom(t, s, 'B');
      expect(room.notSelected).toBe(0);
      expect((await t.sqlAdmin('select status from invitations where id = $1', [s.invC]))[0].status).toBe('revoked');
      expect((await s.cara.get(`/api/cases/${CASE_1}`)).status).toBe(404);
      expect(await count(t, 'outbox_events', "type = 'quote.not_selected'")).toBe(0);
    } finally { await t.close(); }
  });
});
