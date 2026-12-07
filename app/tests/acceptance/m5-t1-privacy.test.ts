// T1, the JARVIS rows: a supplier gets only completeness checks of its own revisions, never an explanation, a revision
// comparison or a draft; another person's task id → 404; row-level security returns 0 foreign rows; a notification preview
// names no other supplier and no price (design review part 5 T1 "JARVIS (no explanation or comparison tasks; another org's
// task id → 404)", "previews (no price, no other name)"; 3.4 "Hidden from Cara"; 4.1 row "JARVIS: explanation, revision
// comparison": supplier "own completeness flags only"; A8; contract 9.2, 9.3).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { ALL_PERSONAS, type Persona } from './helpers.js';
import { CASE_1, ORG, ok } from './m2-helpers.js';
import { text } from './m3-helpers.js';
import { type Asked, JV_API, EXPLAIN_S1, DRAFT_TEXT, CHECK_C_R1, askedStory, panel, decideNow, previewOf } from './m5-helpers.js';

describe('T1 JARVIS rows', () => {
  let t: TestApp; let s: Asked;
  const owner: Record<string, Persona> = {}; // task id → the person it was written for
  const uid = (p: Persona) => t.personas[p].userId;
  beforeAll(async () => {
    t = await createTestApp(); s = await askedStory(t);
    for (const p of ['ana', 'ben', 'cara'] as const) {
      for (const r of await t.sqlAdmin('select id from jarvis_tasks where audience_user_id = $1', [uid(p)])) owner[r.id] = p;
    }
  });
  afterAll(async () => { await t.close(); });

  it('the story wrote 6 tasks: 3 for Ana, 2 for Ben, 1 for Cara, and one draft [contract 9.2 table]', async () => {
    const by = (p: Persona) => Object.values(owner).filter((x) => x === p).length;
    expect([by('ana'), by('ben'), by('cara')]).toEqual([3, 2, 1]);
  });

  for (const [p, letter, n] of [['ben', 'B', 2], ['cara', 'C', 1]] as const) {
    it(`${p} gets only \`completeness_check\` tasks (${n}), each citing only ${letter}'s own revisions [T1; contract 9.3 "A supplier therefore gets only completeness checks of their own revisions"]`, async () => {
      const j = await panel(s[p]);
      expect(j.side).toBe('supplier');
      expect(j.ask).toBeNull();
      expect(j.tasks.map((x: any) => x.kind)).toEqual(Array(n).fill('completeness_check'));
      for (const task of j.tasks) {
        expect(task.agent).toBe('02');
        for (const l of task.lines) for (const c of l.cites) expect(c).toMatch(new RegExp(`^${letter} r\\d$`));
      }
    });
    it(`${p} never gets an explanation, a revision comparison, a deadline watch or a draft [T1; contract 9.3 "never an explanation, a revision comparison or a draft"]`, async () => {
      const j = await panel(s[p]);
      expect(j.tasks.filter((x: any) => x.kind !== 'completeness_check')).toEqual([]);
      expect(j.tasks.flatMap((x: any) => x.drafts)).toEqual([]);
      const body = JSON.stringify(j);
      for (const m of [...EXPLAIN_S1.map((l) => l.text), DRAFT_TEXT, 'S-1', letter === 'B' ? 'C r1' : 'B r']) expect(body, m).not.toContain(m);
    });
    it(`${p}'s case page shows the panel "JARVIS · your completeness check" with own tasks only: no explanation, draft, snapshot or other supplier [T1; contract 9.5 supplier's case page]`, async () => {
      const html = (await s[p].get(`/cases/${CASE_1}`)).body;
      const tx = text(html);
      expect(tx).toContain('JARVIS · your completeness check');
      expect(html.match(/data-kind="[a-z_]+"/g)).toEqual(Array(n).fill('data-kind="completeness_check"'));
      for (const m of ["goods total is 99.90", 'known total', 'Draft for your review', 'Please state freight', 'S-1', letter === 'B' ? 'Velmora' : 'Quillstone', letter === 'B' ? '49.70' : '49.80']) expect(tx, m).not.toContain(m);
    });
    it(`${p}'s queue counts only own completeness checks and names nothing else [contract 9.3 \`GET /api/jarvis/queue\`]`, async () => {
      const q = (await s[p].get('/api/jarvis/queue')).json();
      expect(q.parts).toMatch(/^\d completeness checks?$/);
      expect(q.previews).toEqual([]);
    });
  }

  it('Ben\'s check of the superseded r1 is `out of date`, of r2 `current` [contract 9.2 "revision tasks: that revision is no longer the current one"]', async () => {
    const tasks = (await panel(s.ben)).tasks;
    const st = (cite: string) => tasks.find((x: any) => x.lines[0].cites.includes(cite)).status;
    expect([st('B r1'), st('B r2')]).toEqual(['out of date', 'current']);
  });

  it('Ben for Cara\'s task id → 404; Cara for Ana\'s explanation id → 404 [T1 "another person\'s task id → 404"; contract 9.3]', async () => {
    const carasTask = Object.keys(owner).find((id) => owner[id] === 'cara')!;
    const r1 = await s.ben.get(`/api/jarvis/tasks/${carasTask}`);
    expect(r1.status).toBe(404);
    expect(r1.body).not.toContain(CHECK_C_R1);
    const r2 = await s.cara.get(`/api/jarvis/tasks/${s.explanation.id}`);
    expect(r2.status).toBe(404);
    expect(r2.body).not.toContain('goods total');
  });

  for (const p of ALL_PERSONAS) {
    it(`${p} reads own task ids and gets 404 with no data for every other person's task id [T1; contract 9.3 \`GET /api/jarvis/tasks/:id\`]`, async () => {
      const c = await t.as(p);
      for (const [id, who] of Object.entries(owner)) {
        const r = await c.get(`/api/jarvis/tasks/${id}`);
        expect(r.status, `${p} on ${who}'s task`).toBe(who === p ? 200 : 404);
        if (who !== p) expect(r.json()).toEqual({ error: { status: 404, code: 'not_found', message: 'Not found' } });
      }
    });
  }
  it('signed out, or an unknown task id → 404 [contract 9.3 "an unknown id → 404"]', async () => {
    expect((await t.anonymous().get(`/api/jarvis/tasks/${s.explanation.id}`)).status).toBe(404);
    expect((await s.ana.get('/api/jarvis/tasks/00000000-0000-4000-8000-00000000dead')).status).toBe(404);
    expect((await s.ana.get('/api/jarvis/tasks/not-an-id')).status).toBe(404);
  });

  for (const p of ['bo', 'bea', 'dev', 'priya', 'rui', 'rhea'] as const) {
    it(`${p} cannot see the case: GET /api/cases/:id/jarvis → 404 and an empty queue [T1; contract 9.3 "Case not visible → 404"]`, async () => {
      const c = await t.as(p);
      const r = await c.get(JV_API);
      expect(r.status).toBe(404);
      expect(r.body).not.toContain('lines');
      const q = await c.get('/api/jarvis/queue');
      if (q.status === 200) expect(q.json()).toMatchObject({ total: 0, previews: [] });
    });
  }
  it('signed out: GET /api/cases/:id/jarvis and the queue → 404 [contract 2.2]', async () => {
    expect((await t.anonymous().get(JV_API)).status).toBe(404);
    expect((await t.anonymous().get('/api/jarvis/queue')).status).toBe(404);
  });

  const OWN: Record<string, [number, number, number]> = { ana: [3, 1, 1], ben: [2, 0, 0], cara: [1, 0, 0], bo: [0, 0, 0], bea: [0, 0, 0], dev: [0, 0, 0], priya: [0, 0, 0] };
  for (const p of Object.keys(OWN) as Persona[]) {
    it(`SQL as ${p}: 0 foreign rows in jarvis_tasks, jarvis_drafts, jarvis_requests; own rows ${OWN[p].join(', ')} [T1 "row-level security returns 0 foreign rows"; data model m5]`, async () => {
      const tasks = await t.sqlAs(p, 'select audience_user_id from jarvis_tasks');
      const drafts = await t.sqlAs(p, 'select reviewer_user_id from jarvis_drafts');
      const reqs = await t.sqlAs(p, 'select requested_by from jarvis_requests');
      expect(tasks.filter((r: any) => r.audience_user_id !== uid(p))).toEqual([]);
      expect(drafts.filter((r: any) => r.reviewer_user_id !== uid(p))).toEqual([]);
      expect(reqs.filter((r: any) => r.requested_by !== uid(p))).toEqual([]);
      expect([tasks.length, drafts.length, reqs.length]).toEqual(OWN[p]);
    });
  }

  it('the person a draft is addressed to never reads it: SQL as Cara returns no draft row, also by id [contract 9.2 "never reads the draft"]', async () => {
    expect(await t.sqlAs('cara', 'select id from jarvis_drafts where id = $1', [s.draftId])).toEqual([]);
    expect(await t.sqlAs('cara', 'select id from jarvis_drafts where audience_user_id = $1', [uid('cara')])).toEqual([]);
  });

  it('a signed-in person cannot write a JARVIS row with SQL: insert, update and delete are refused or touch nothing [design review 4.3]', async () => {
    for (const sql of ["update jarvis_drafts set status = 'rejected'", 'delete from jarvis_tasks', "update jarvis_tasks set lines = '[]'::jsonb", 'delete from jarvis_requests']) {
      for (const p of ['ana', 'cara'] as const) { try { await t.sqlAs(p, sql); } catch { /* refused */ } }
    }
    expect(await t.sqlAdmin("select count(*)::int as n from jarvis_drafts where status = 'pending'")).toEqual([{ n: 1 }]);
    expect((await t.sqlAdmin('select count(*)::int as n from jarvis_tasks'))[0].n).toBe(6);
    expect((await t.sqlAdmin("select count(*)::int as n from jarvis_tasks where lines = '[]'::jsonb"))[0].n).toBe(0);
    expect((await t.sqlAdmin('select count(*)::int as n from jarvis_requests'))[0].n).toBe(1);
  });

  describe('after Ana approves the draft', () => {
    beforeAll(async () => { await ok(decideNow(t, s.ana, 'approve', s.draftId)); });

    for (const p of ['ben', 'cara'] as const) {
      it(`the outbox events \`jarvis.explain.requested\` and \`jarvis.draft.*\` are not readable by ${p}: SQL and GET /api/cases/:id/events [T1; contract 9.1 "(buyer only)"]`, async () => {
        expect(await t.sqlAs(p, "select type from outbox_events where type like 'jarvis.%'")).toEqual([]);
        const types = (await s[p].get(`/api/cases/${CASE_1}/events`)).json().events.map((e: any) => e.type);
        expect(types.filter((x: string) => x.startsWith('jarvis.') || x === 'comparison.reviewed')).toEqual([]);
      });
    }
    it('Ana reads them; they are marked buyer only [contract 9.1]', async () => {
      const rows = await t.sqlAdmin("select type, buyer_only from outbox_events where type like 'jarvis.%' order by seq");
      expect(rows).toEqual([{ type: 'jarvis.explain.requested', buyer_only: true }, { type: 'jarvis.draft.approved', buyer_only: true }]);
      expect((await t.sqlAs('ana', "select type from outbox_events where type like 'jarvis.%'")).length).toBe(2);
    });
    it('Cara reads `correction.requested` about herself; Ben does not [contract 7.1]', async () => {
      expect((await t.sqlAs('cara', "select type from outbox_events where type = 'correction.requested'")).length).toBe(1);
      expect(await t.sqlAs('ben', "select type from outbox_events where type = 'correction.requested'")).toEqual([]);
    });

    it('Cara has exactly one notification preview: the correction with the buyer\'s reason, no other supplier, no price [T1; contract 9.3 preview; design review A8]', async () => {
      const pv = (await s.cara.get('/api/jarvis/queue')).json().previews;
      expect(pv.map((x: any) => [x.caseId, x.body])).toEqual([[CASE_1, previewOf(DRAFT_TEXT)]]);
      for (const m of ['Quillstone', 'Ben', ' B ', '(B)', '49.', 'SYN ', 'JARVIS', 'draft']) expect(pv[0].body, m).not.toContain(m);
      expect(pv[0].body).not.toMatch(/\d+\.\d\d/);
    });
    for (const p of ['ana', 'ben', 'bo', 'bea', 'dev', 'priya'] as const) {
      it(`${p} does not read Cara's preview: queue and SQL return none [T1 "readable by its person only"; data model \`notification_previews\`]`, async () => {
        const q = await (await t.as(p)).get('/api/jarvis/queue');
        if (q.status === 200) expect(q.json().previews).toEqual([]);
        expect(await t.sqlAs(p, 'select id from notification_previews')).toEqual([]);
      });
    }
    it('SQL as Cara returns her one preview and none of anyone else [T1; data model]', async () => {
      expect(await t.sqlAs('cara', 'select user_id, org_id from notification_previews')).toEqual([{ user_id: uid('cara'), org_id: ORG.C }]);
    });
    it('Cara\'s desk shows the preview with the reason only; her case shows the reason, not the draft or the explanation [job file Task 5]', async () => {
      const desk = text((await s.cara.get('/desk')).body);
      expect(desk).toContain(previewOf(DRAFT_TEXT));
      const page = (await s.cara.get(`/cases/${CASE_1}`)).body;
      expect(page).toContain('data-testid="correction-reason"');
      for (const m of ['Draft for your review', 'from JARVIS 02', 'goods total is', 'Quillstone']) expect(text(page), m).not.toContain(m);
    });
    it('the approved draft stays unreadable for Cara and Ben (SQL: 0 rows) [contract 9.2]', async () => {
      for (const p of ['cara', 'ben'] as const) expect(await t.sqlAs(p, 'select id from jarvis_drafts')).toEqual([]);
    });
  });
});
