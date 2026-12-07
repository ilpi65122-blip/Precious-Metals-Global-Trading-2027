// T20 the operator reads counts only: `GET /api/tower/jarvis` and the tower page hold counts; the operator database role
// reads no JARVIS table and no notification preview, only the view `jarvis_health`; no JARVIS text, draft text or price on
// any operator page or route (design review part 5 T20; 4.3 "Operator metadata only" [A18]; 3.4 control tower "Hidden from
// Priya"; 4.1 row "JARVIS: explanation…" → operator "health and counts"; contract 9.3 `GET /api/tower/jarvis`, 9.5).
// SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp, type Client } from '../../src/testing.js';
import { ok } from './m2-helpers.js';
import { text } from './m3-helpers.js';
import { type Asked, ALL_PERSONAS, EXPLAIN_S1, DRAFT_TEXT, EDITED, REVCMP_C, CHECK_C_R1, JV_TABLES, askedStory, jarvisStory, decideNow, caraR2, postTask, events, reviewAndAsk } from './m5-helpers.js';
import { people } from '../../seed/cast.js';

const HEALTH_KEYS = ['draftsPending', 'eventsBehind', 'refused', 'state', 'tasks'];
const health = async (c: Client) => (await c.get('/api/tower/jarvis')).json().jarvis;
const healthLine = (html: string) => { const at = html.indexOf('data-testid="jv-health"'); return text(html.slice(at, html.indexOf('</p>', at))).replace(/^[^>]*>/, '').trim(); };

describe('T20 the counts of the sample story', () => {
  let t: TestApp; let priya: Client;
  beforeAll(async () => { t = await createTestApp(); await jarvisStory(t); priya = await t.as('priya'); });
  afterAll(async () => { await t.close(); });

  it('`GET /api/tower/jarvis` after the story and one pass: online, events behind 0, drafts pending 0, refused 0, tasks 5; no other field [T20; contract 9.3; job file Task 1]', async () => {
    const j = await health(priya);
    expect(Object.keys(j).sort()).toEqual(HEALTH_KEYS);
    expect(j).toEqual({ state: 'online', eventsBehind: 0, draftsPending: 0, refused: 0, tasks: 5 });
  });

  it('the tower page reads "JARVIS: online · events behind 0 · drafts pending 0 · refused posts 0 · tasks written 5" [job file Task 1; contract 9.5 `jv-health`]', async () => {
    expect(healthLine((await priya.get('/tower')).body)).toBe('JARVIS: online · events behind 0 · drafts pending 0 · refused posts 0 · tasks written 5');
  });

  for (const p of ALL_PERSONAS.filter((x) => x !== 'priya')) {
    it(`${p} on GET /api/tower/jarvis → 404 [contract 9.3 "operator, tower.view; others 404"]`, async () => {
      const r = await (await t.as(p)).get('/api/tower/jarvis');
      expect(r.status).toBe(404);
      expect(r.body).not.toContain('eventsBehind');
    });
  }
  it('signed out on GET /api/tower/jarvis → 404 [contract 2.2]', async () => { expect((await t.anonymous().get('/api/tower/jarvis')).status).toBe(404); });

  it('every count is a number and the state a word: no text, list or id [T20 "counts only"]', async () => {
    const j = await health(priya);
    for (const k of ['eventsBehind', 'draftsPending', 'refused', 'tasks']) expect(typeof j[k], k).toBe('number');
    expect(['online', 'offline', 'paused']).toContain(j.state);
  });

  it('events behind counts the events the worker has not acknowledged yet; one refused post is counted [contract 9.3, 9.4]', async () => {
    const s2 = await t.as('ana');
    await reviewAndAsk(t, s2);
    const j = await health(priya);
    expect(j.eventsBehind).toBe((await events(t)).events.length);
    expect(j.eventsBehind).toBe(2);
    const seq = (await events(t)).events[1].seq;
    expect((await postTask(t, { eventSeq: seq, kind: 'comparison_explanation', lines: [{ text: 'Uncited.', cites: [] }] })).status).toBe(422);
    await t.jarvis.tick();
    expect(await health(priya)).toEqual({ state: 'online', eventsBehind: 0, draftsPending: 1, refused: 1, tasks: 6 });
    expect(healthLine((await priya.get('/tower')).body)).toBe('JARVIS: online · events behind 0 · drafts pending 1 · refused posts 1 · tasks written 6');
  });
});

describe('T20 nothing of JARVIS reaches the operator', () => {
  let t: TestApp; let s: Asked; let priya: Client;
  const PAGES = ['/tower', '/tower/audit'];
  const ROUTES = ['/api/tower/jarvis', '/api/tower/cases', '/api/tower/audit', '/api/tower/orgs'];
  const TEXTS = [...EXPLAIN_S1.map((l) => l.text), DRAFT_TEXT, EDITED, 'SYN-EDIT', REVCMP_C, CHECK_C_R1, 'Please state freight', 'Correction requested on your quote', 'goods total', 'known total', 'Both totals known'];
  const PRICES = ['49.80', '49.70', '50.10', '120.00', '140.00', '150.00', '99.90', '219.90', '79.90', '49,870.20', '49870.20', '49,750.20', '49750.20', '49650.30', '49,650.30', '49,790.30', '49790.30'];
  beforeAll(async () => {
    t = await createTestApp(); s = await askedStory(t);
    await ok(decideNow(t, s.ana, 'approve', s.draftId, EDITED)); // an edited approval, a preview for Cara
    await caraR2(s.cara); await t.jarvis.tick();
    await reviewAndAsk(t, s.ana); await t.jarvis.tick();
    priya = await t.as('priya');
  });
  afterAll(async () => { await t.close(); });

  for (const table of [...JV_TABLES, 'jarvis_state', 'jarvis_event_acks', 'service_tokens']) {
    it(`as the operator database role, \`${table}\` is refused or empty [T20; contract 9.3 "no grant on any JARVIS table"; data model m5]`, async () => {
      let rows: any[] | null = null;
      try { rows = await t.sqlOperator(`select * from ${table}`); } catch { rows = null; }
      if (rows !== null) expect(rows).toEqual([]);
      expect((await t.sqlAdmin(`select count(*)::int as n from ${table}`))[0].n, 'the table has rows to hide').toBeGreaterThan(0);
    });
  }

  it('as the operator database role, `jarvis_health` is readable: one row of counts and times only [T20; data model view `jarvis_health`]', async () => {
    const rows = await t.sqlOperator('select * from jarvis_health');
    expect(rows.length).toBe(1);
    expect(Object.keys(rows[0]).sort()).toEqual(['drafts_pending', 'events_behind', 'last_seen_at', 'paused', 'refused', 'tasks_total']);
    expect(rows[0]).toMatchObject({ paused: false, refused: 0 });
    expect(Number(rows[0].tasks_total)).toBe(9);
    expect(Number(rows[0].drafts_pending)).toBe(0);
  });

  it('the operator role cannot write the view or the state: pausing goes through the engine only [design review 4.3]', async () => {
    await expect(t.sqlOperator('update jarvis_state set paused = true')).rejects.toBeTruthy();
    await expect(t.sqlOperator("update jarvis_health set paused = true")).rejects.toBeTruthy();
    expect((await t.sqlAdmin('select paused from jarvis_state'))[0].paused).toBe(false);
  });

  it('`case_metadata` and `audit_metadata` as the operator role hold no JARVIS text, draft text or price [T20; design review 4.3 "Operator metadata only"]', async () => {
    const meta = JSON.stringify(await t.sqlOperator('select * from case_metadata')) + JSON.stringify(await t.sqlOperator('select * from audit_metadata'));
    for (const m of [...TEXTS, ...PRICES]) expect(meta, m).not.toContain(m);
  });

  for (const url of [...PAGES, ...ROUTES]) {
    it(`${url} as Priya holds no JARVIS line, draft text, edited text or preview text [T20 "never a JARVIS text"; job file Task 8]`, async () => {
      const r = await priya.get(url);
      expect(r.status, r.body.slice(0, 200)).toBe(200);
      const body = url.startsWith('/api') ? r.body : text(r.body);
      for (const m of TEXTS) expect(body.toLowerCase(), m).not.toContain(m.toLowerCase());
    });
    it(`${url} as Priya holds no price or amount of any quote [T20; design review 3.4 "Hidden from Priya: prices"]`, async () => {
      const r = await priya.get(url);
      const body = url.startsWith('/api') ? r.body : text(r.body);
      for (const m of PRICES) expect(body, m).not.toContain(m);
    });
  }

  it('`GET /api/tower/jarvis` and the page\'s health line name no person and no organization [T20 "no person name"; contract 9.3 "reads no JARVIS text, draft, name or price"]', async () => {
    const line = healthLine((await priya.get('/tower')).body) + (await priya.get('/api/tower/jarvis')).body;
    for (const p of people) for (const v of [p.name, p.short, p.userId]) expect(line, v).not.toContain(v);
    for (const o of ['Ardent', 'Quillstone', 'Velmora', 'Tessaro']) expect(line).not.toContain(o);
  });

  it('the tower audit lists the JARVIS actions as metadata (action, actor, result) with no reason or text [design review 4.3 `audit_metadata`]', async () => {
    const ev = (await priya.get('/api/tower/audit')).json().events as any[];
    const jv = ev.filter((e) => String(e.action).startsWith('jarvis.'));
    expect(jv.map((e) => e.action)).toEqual(expect.arrayContaining(['jarvis.explain.request', 'jarvis.draft.approve', 'jarvis.task.proposed']));
    for (const e of jv) expect(Object.keys(e).sort()).toEqual(['action', 'actor', 'actorOrg', 'at', 'caseId', 'id', 'result']);
  });

  it('Priya has no JARVIS panel, queue text or task on a case: the case page and its JARVIS read are 404 [T20; contract 9.3 "Case not visible → 404"]', async () => {
    expect((await priya.get('/api/cases/PMGT-2027-001/jarvis')).status).toBe(404);
    expect((await priya.get('/cases/PMGT-2027-001')).status).toBe(404);
    expect((await priya.get(`/api/jarvis/tasks/${s.explanation.id}`)).status).toBe(404);
    const q = (await priya.get('/api/jarvis/queue'));
    if (q.status === 200) expect(q.json()).toMatchObject({ total: 0, previews: [] });
  });
});
