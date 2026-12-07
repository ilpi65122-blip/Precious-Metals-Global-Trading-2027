// T3, the draft part: a pending draft to a person who lost access is blocked, not approved: `jarvis.draft.approve` answers
// 200 with `draftStatus: "blocked"`, no correction is requested, and the draft is `blocked` and final (design review part 5
// T3 "(a) … pending JARVIS drafts to Cara → blocked"; row m5 "recipient lost access → blocked"; 4.2 "JARVIS task / draft";
// m5 job file Output T3; contract 9.1 checks of `jarvis.draft.approve`).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Res } from '../../src/testing.js';
import { membershipVersion } from './helpers.js';
import { CASE_1, ORG, act, ok, buyerAct, caseVersion, auditCounts } from './m2-helpers.js';
import { buyerCase } from './m3-helpers.js';
import { type Asked, EDITED, askedStory, panel, tasksOf, decideNow, count, auditAndOutbox, DRAFT_TEXT } from './m5-helpers.js';

const B_BLANK = { currency: 'SYN', priceBasis: 'per fine gram', unitPrice: '49.80', validUntil: 'D3 17:00' }; // B r2 with three blanks: a draft to Ben

interface Way { name: string; to: 'cara' | 'ben'; story?: Parameters<typeof askedStory>[1]; lose: (t: TestApp, s: Asked) => Promise<unknown>; quoteAfter: string }
const WAYS: Way[] = [
  { name: '(a) Ana revokes C\'s invitation', to: 'cara', quoteAfter: 'under_review',
    lose: (t, s) => ok(buyerAct(t, s.ana, 'invitation.revoke', { invitationId: s.invC, reason: 'synthetic: invitation withdrawn' })) },
  { name: '(b) Cara\'s membership is ended (her organization has no admin persona: the membership and her assignments are set to revoked as `membership.revoke` does)', to: 'cara', quoteAfter: 'under_review',
    lose: async (t) => {
      await t.sqlAdmin("update memberships set status = 'revoked', revoked_at = now(), revoked_by = $2, revoke_reason = 'synthetic: left the organization', version = version + 1 where id = $1", [t.personas.cara.membershipId, t.personas.bea.userId]);
      await t.sqlAdmin("update case_assignments set status = 'revoked' where user_id = $1", [t.personas.cara.userId]);
    } },
  { name: '(b) Bea, B\'s organization admin, revokes Ben\'s membership (draft to Ben for a B r2 with three blanks)', to: 'ben', story: { benR2Quote: B_BLANK }, quoteAfter: 'under_review',
    lose: async (t) => {
      const bea = await t.as('bea'); const mid = t.personas.ben.membershipId;
      await ok(act(bea, 'membership.revoke', { expectedVersion: await membershipVersion(t, mid), payload: { membershipId: mid, reason: 'synthetic: left the organization' } }));
    } },
  { name: '(c) the operator suspends organization C', to: 'cara', quoteAfter: 'under_review',
    lose: async (t) => ok(act(await t.as('priya'), 'org.suspend', { payload: { orgId: ORG.C, reason: 'synthetic: review pending' } })) },
];

for (const w of WAYS) {
  describe(`T3 pending draft, then ${w.name}`, () => {
    let t: TestApp; let s: Asked; let draftId: string; let r: Res; let before: { ok: number; denied: number; outbox: number }; let v: number;
    beforeAll(async () => {
      t = await createTestApp(); s = await askedStory(t, w.story);
      const d = s.explanation.drafts.find((x: any) => x.to.toLowerCase().startsWith(w.to));
      draftId = d.id;
      expect(d.status).toBe('pending');
      await w.lose(t, s);
      before = await auditCounts(t); v = await caseVersion(t);
      r = await decideNow(t, s.ana, 'approve', draftId, w.to === 'cara' ? EDITED : undefined);
    });
    afterAll(async () => { await t.close(); });

    it('`jarvis.draft.approve` answers 200 with `draftStatus: "blocked"` and no correction id [T3; contract 9.1 results]', async () => {
      expect(r.status, r.body).toBe(200);
      expect(r.json().result).toMatchObject({ caseId: CASE_1, draftId, draftStatus: 'blocked' });
      expect(r.json().result.correctionId).toBeUndefined();
    });

    it('no correction request row was written and the quote is not returned [T3 "no correction request row"]', async () => {
      expect(await count(t, 'correction_requests')).toBe(0);
      expect((await t.sqlAdmin('select status from quotes where supplier_org_id = $1', [t.personas[w.to].orgId]))[0].status).toBe(w.quoteAfter);
      expect((await buyerCase(s.ana)).case.status).not.toBe('Correction requested');
    });

    it('the draft is stored `blocked`, decided by Ana, with no correction id [T3; data model `jarvis_drafts`]', async () => {
      const [d] = await t.sqlAdmin('select status, correction_id, decided_by, decided_at from jarvis_drafts where id = $1', [draftId]);
      expect([d.status, d.correction_id, d.decided_by]).toEqual(['blocked', null, t.personas.ana.userId]);
      expect(d.decided_at).not.toBeNull();
      const shown = tasksOf(await panel(s.ana), 'comparison_explanation')[0].drafts.find((x: any) => x.id === draftId);
      expect(shown.status).toBe('blocked');
    });

    it('no notification preview was written for the person who lost access [T3; contract 9.1 "nothing else"]', async () => {
      expect(await count(t, 'notification_previews')).toBe(0);
    });

    it('one audit event `jarvis.draft.approve` (ok) and one outbox event `jarvis.draft.blocked`, buyer only; case version + 1; no `correction.requested` [contract 9.1 outbox type]', async () => {
      const after = await auditCounts(t);
      expect({ ok: after.ok - before.ok, denied: after.denied - before.denied, outbox: after.outbox - before.outbox }).toEqual({ ok: 1, denied: 0, outbox: 1 });
      const [o] = await t.sqlAdmin('select type, buyer_only from outbox_events order by seq desc limit 1');
      expect(o).toEqual({ type: 'jarvis.draft.blocked', buyer_only: true });
      expect(await count(t, 'outbox_events', "type = 'correction.requested'")).toBe(0);
      expect(await caseVersion(t)).toBe(v + 1);
      const txt = await auditAndOutbox(t);
      for (const m of [EDITED, DRAFT_TEXT]) expect(txt).not.toContain(m);
    });

    it('blocked is final: approving again → 409 "This draft is already blocked" [T3 "blocked and final"; contract 9.1]', async () => {
      const again = await decideNow(t, s.ana, 'approve', draftId);
      expect([again.status, again.json().error.message]).toEqual([409, 'This draft is already blocked']);
    });

    it('blocked is final: rejecting → 409 "This draft is already blocked"; the row is unchanged [T3; contract 9.1]', async () => {
      const again = await decideNow(t, s.ana, 'reject', draftId);
      expect([again.status, again.json().error.message]).toEqual([409, 'This draft is already blocked']);
      expect((await t.sqlAdmin('select status from jarvis_drafts where id = $1', [draftId]))[0].status).toBe('blocked');
    });

    it('the database refuses to change the blocked draft back to pending or to approved [contract 9.2 "A decided draft is final"]', async () => {
      for (const sql of ["update jarvis_drafts set status = 'pending', decided_at = null, decided_by = null where id = $1", "update jarvis_drafts set status = 'approved' where id = $1"]) {
        let err: any = null;
        try { await t.sqlAdmin(sql, [draftId]); } catch (e) { err = e; }
        expect(err, sql).not.toBeNull();
      }
    });

    it('the person who lost access reads nothing new: no preview, no correction on the case [T3]', async () => {
      const c = await t.app.inject({ method: 'POST', url: '/sign-in', headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: `persona=${w.to}` });
      const cookie = String(([] as string[]).concat(c.headers['set-cookie'] as any ?? [])[0] ?? '').split(';')[0];
      const q = await t.app.inject({ method: 'GET', url: '/api/jarvis/queue', headers: cookie ? { cookie } : {} });
      if (q.statusCode === 200) expect(JSON.parse(q.body).previews).toEqual([]);
      expect(q.body).not.toContain('Correction requested on your quote');
    });
  });
}
