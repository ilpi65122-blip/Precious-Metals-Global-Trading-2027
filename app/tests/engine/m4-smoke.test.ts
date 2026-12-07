// m4 engine smoke (written by the builder): open a discussion with acknowledged gaps, the room, privacy, close.
// SYNTHETIC DEMO figures (design review 3.2).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { loadSample } from '../../src/engine/sample.js';

let t: TestApp;
const C = 'PMGT-2027-001';
beforeAll(async () => { t = await createTestApp(); await loadSample(t.db, { userId: t.personas.priya.userId, orgId: t.personas.priya.orgId }); });
afterAll(async () => { await t.close(); });

const ver = async (c: any) => (await c.get(`/api/cases/${C}`)).json().case.version as number;
const act = async (c: any, action: string, payload: any, key?: string) =>
  c.post('/api/actions', { action, caseId: C, expectedVersion: await ver(c), payload, ...(key ? { idempotencyKey: key } : {}) });
const room = async (c: any, action: string, payload: any) => c.post('/api/actions', { action, caseId: C, payload });

describe('m4 smoke: open discussion and room', () => {
  it('opens one room on C r1 with three acknowledged gaps; the others see nothing', async () => {
    const ana = await t.as('ana'); const ben = await t.as('ben'); const cara = await t.as('cara'); const bo = await t.as('bo'); const priya = await t.as('priya');
    let cmp = (await ana.get(`/api/cases/${C}/comparison`)).json();
    const cRev = cmp.columns[1].revision.id; const bRev = cmp.columns[0].revision.id; const gaps = cmp.columns[1].gaps.map((g: any) => g.id);
    expect(gaps).toHaveLength(3);
    expect((await ana.get(`/api/cases/${C}`)).json().can.openDiscussion).toBe(true);
    // No snapshot yet → 422; with a snapshot but a missing tick → 422 with the exact text.
    expect((await act(ana, 'room.open', { revisionId: cRev })).status).toBe(422);
    const snap = (await act(ana, 'comparison.snapshot', {})).json().result.snapshotId;
    const two = await act(ana, 'room.open', { revisionId: cRev, snapshotId: snap, acknowledgedGaps: gaps.slice(0, 2) });
    expect([two.status, two.json().error.message]).toEqual([422, 'Acknowledge 1 open gap to continue']);
    const none = await act(ana, 'room.open', { revisionId: cRev, snapshotId: snap });
    expect(none.json().error.message).toBe('Acknowledge 3 open gaps to continue');
    expect((await t.sqlAdmin('select count(*)::int as n from rooms'))[0].n).toBe(0);
    // Suppliers cannot open a discussion.
    expect((await ben.post('/api/actions', { action: 'room.open', caseId: C, expectedVersion: await ver(ana), payload: { revisionId: bRev, snapshotId: snap } })).status).toBe(403);

    const body = { revisionId: cRev, snapshotId: snap, acknowledgedGaps: gaps };
    const v = await ver(ana);
    const opened = await ana.post('/api/actions', { action: 'room.open', caseId: C, expectedVersion: v, payload: body, idempotencyKey: 'open-1' });
    expect(opened.status).toBe(200);
    expect(opened.json().result).toMatchObject({ status: 'Discussion open', agendaItems: 3, notSelected: 1 });
    // Same key and payload → the same room, no second audit event. Same key, other payload → 409.
    const again = await ana.post('/api/actions', { action: 'room.open', caseId: C, expectedVersion: v, payload: body, idempotencyKey: 'open-1' });
    expect(again.json().result.roomId).toBe(opened.json().result.roomId);
    expect((await ana.post('/api/actions', { action: 'room.open', caseId: C, expectedVersion: v, payload: { ...body, revisionId: bRev }, idempotencyKey: 'open-1' })).status).toBe(409);
    expect((await t.sqlAdmin(`select count(*)::int as n from audit_events where action = 'room.open' and result = 'ok'`))[0].n).toBe(1);
    // A second room is refused with the exact reason.
    const second = await act(ana, 'room.open', { revisionId: bRev, snapshotId: snap });
    expect([second.status, second.json().error.message]).toEqual([409, 'Another quote is already selected']);
    expect((await t.sqlAdmin('select count(*)::int as n from rooms'))[0].n).toBe(1);

    expect((await ana.get(`/api/cases/${C}`)).json().case).toMatchObject({ status: 'Discussion open', responsible: 'Ana (A) and Cara (C)', nextAction: 'Discuss; close with a reason', gaps: 0 });
    expect((await cara.get(`/api/cases/${C}`)).json().case).toMatchObject({ status: 'Discussion open', responsible: 'Ana (buyer) and Cara (you)' });
    expect((await ben.get(`/api/cases/${C}`)).json().case).toMatchObject({ status: 'Not selected', responsible: '—', nextAction: 'none' });
    const benPage = (await ben.get(`/cases/${C}`)).body;
    expect(benPage).toContain('Not selected'); expect(benPage).not.toContain('Velmora'); expect(benPage).not.toContain('49.70');
    expect((await t.sqlAdmin(`select status from gaps order by field`)).map((g: any) => g.status)).toEqual(Array(3).fill('acknowledged_into_room'));

    // The room: both participants read it; nobody else does.
    const r = (await ana.get(`/api/cases/${C}/room`)).json();
    expect(r.room.agenda.map((a: any) => a.body)).toEqual(['Freight not stated in r1 (acknowledged gap)', 'Insurance not stated in r1 (acknowledged gap)', 'Tax status not stated in r1 (acknowledged gap)']);
    expect(r.room.snapshot).toBe('S-1');
    const rc = (await cara.get(`/api/cases/${C}/room`)).json();
    expect(rc.room.snapshot).toBeNull(); expect(rc.can).toMatchObject({ post: true, close: true, revokeParticipant: false });
    for (const who of [ben, bo, priya]) { expect((await who.get(`/api/cases/${C}/room`)).status).toBe(404); expect((await who.get(`/cases/${C}/room`)).status).toBe(404); }
    expect((await room(ben, 'room.message.post', { body: 'hello' })).status).toBe(404);
    expect(await t.sqlAs('ben', 'select 1 from rooms')).toHaveLength(0);
    expect(await t.sqlAs('ben', 'select 1 from room_messages')).toHaveLength(0);

    expect((await room(ana, 'room.message.post', { body: 'Can you confirm the assay certificate format?' })).status).toBe(200);
    expect((await room(cara, 'room.message.post', { body: 'Yes, one certificate per bar.' })).status).toBe(200);
    expect((await room(cara, 'room.agenda.add', { body: 'Assay certificate format' })).status).toBe(200);
    expect((await room(ana, 'room.note.add', { body: 'Ana private: check tax with Bo.' })).status).toBe(200);
    expect((await room(cara, 'room.note.add', { body: 'Cara private: freight quote pending.' })).status).toBe(200);
    expect((await room(ana, 'room.message.post', { body: '   ' })).status).toBe(422);
    const va = (await ana.get(`/api/cases/${C}/room`)).json().room; const vc = (await cara.get(`/api/cases/${C}/room`)).json().room;
    expect(va.messages).toHaveLength(2); expect(vc.messages).toHaveLength(2);
    expect(va.notes.map((n: any) => n.body)).toEqual(['Ana private: check tax with Bo.']);
    expect(vc.notes.map((n: any) => n.body)).toEqual(['Cara private: freight quote pending.']);
    expect(await t.sqlAs('cara', 'select body from room_notes')).toEqual([{ body: 'Cara private: freight quote pending.' }]);
    // Events: no text; the other side does not see a private-note event; Ben sees no room event at all.
    const caraEvents = (await cara.get(`/api/cases/${C}/events`)).json().events.map((e: any) => e.type);
    expect(caraEvents.filter((x: string) => x === 'room.note.added')).toHaveLength(1);
    const benEvents = (await ben.get(`/api/cases/${C}/events`)).json().events.map((e: any) => e.type);
    expect(benEvents.some((x: string) => x.startsWith('room.') || x === 'gap.acknowledged')).toBe(false);
    expect(benEvents).toContain('quote.not_selected');
    expect(JSON.stringify(await t.sqlAdmin(`select payload, after from outbox_events o full join audit_events a on false`))).not.toMatch(/assay|private/i);
    // The operator: metadata only, no grant on the room tables.
    const tower = (await priya.get('/api/tower/cases')).json().cases[0];
    expect(tower).toMatchObject({ status: 'Discussion open', responsible: 'Ana (A) and Cara (C)' });
    await expect(t.sqlOperator('select 1 from room_messages')).rejects.toThrow();

    // Resolve an agenda item, revoke-and-close.
    const item = va.agenda[0].id;
    expect((await room(cara, 'room.agenda.resolve', { agendaItemId: item })).status).toBe(200);
    expect((await room(cara, 'room.agenda.resolve', { agendaItemId: item })).status).toBe(409);
    expect((await room(cara, 'room.participant.revoke', { userId: t.personas.ana.userId, reason: 'x' })).status).toBe(403);
    expect((await room(cara, 'room.close', {})).status).toBe(422);
    expect((await room(cara, 'room.close', { reason: 'Terms to be agreed outside the platform.' })).status).toBe(200);
    expect((await ana.get(`/api/cases/${C}`)).json().case).toMatchObject({ status: 'Closed', responsible: '—', nextAction: 'none' });
    expect((await cara.get(`/api/cases/${C}`)).json().case.status).toBe('Closed');
    expect((await room(ana, 'room.message.post', { body: 'late' })).status).toBe(409);
    expect((await ana.get(`/api/cases/${C}/room`)).json().room).toMatchObject({ status: 'closed', closeReason: 'Terms to be agreed outside the platform.' });
    expect((await ana.get(`/cases/${C}/room`)).body).toContain('The room is read-only');
  });
});
