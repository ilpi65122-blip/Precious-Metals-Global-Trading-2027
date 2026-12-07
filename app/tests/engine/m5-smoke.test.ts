// m5 smoke (main session): the sample story, the worker's passes, ask → explanation + draft → approve → correction.
import { describe, it, expect } from 'vitest';
import { createTestApp } from '../../src/testing.js';

describe('m5 smoke: JARVIS (simulated)', () => {
  it('explains a reviewed comparison with citations, drafts a correction, and the approval requests it', async () => {
    const t = await createTestApp();
    try {
      const priya = await t.as('priya'); const ana = await t.as('ana'); const cara = await t.as('cara'); const ben = await t.as('ben');
      expect((await priya.post('/api/demo/sample')).status).toBe(200);
      const C = 'PMGT-2027-001';
      const first = await t.jarvis.tick();
      expect(first.refused).toBe(0);
      const v = async () => (await ana.get(`/api/cases/${C}`)).json().case.version;
      const act = (c: any, action: string, payload: any, expectedVersion?: number) => c.post('/api/actions', { action, caseId: C, expectedVersion, payload });
      const snap = (await act(ana, 'comparison.snapshot', {}, await v())).json().result;
      const asked = await act(ana, 'jarvis.explain.request', { snapshotId: snap.snapshotId }, await v());
      expect(asked.status, asked.body).toBe(200);
      expect((await act(ana, 'jarvis.explain.request', { snapshotId: snap.snapshotId }, await v())).status).toBe(409);
      await t.jarvis.tick();
      const j = (await ana.get(`/api/cases/${C}/jarvis`)).json().jarvis;
      const ex = j.tasks.find((x: any) => x.kind === 'comparison_explanation');
      console.log(JSON.stringify(j.tasks.map((x: any) => [x.title, x.status, x.lines.map((l: any) => `${l.text} [${l.cites}]`), x.drafts]), null, 1));
      expect(ex.status).toBe('current');
      expect(ex.drafts).toHaveLength(1);
      // Suppliers: own completeness check only; never the explanation.
      const cj = (await cara.get(`/api/cases/${C}/jarvis`)).json().jarvis;
      expect(cj.tasks.map((x: any) => x.kind)).toEqual(['completeness_check']);
      expect((await ben.get(`/api/jarvis/tasks/${ex.id}`)).status).toBe(404);
      const ok = await act(ana, 'jarvis.draft.approve', { draftId: ex.drafts[0].id }, await v());
      expect(ok.status, ok.body).toBe(200);
      expect((await ana.get(`/api/cases/${C}`)).json().case.status).toBe('Correction requested');
      expect((await cara.get('/api/jarvis/queue')).json().previews).toHaveLength(1);
      expect((await ana.get(`/cases/${C}`)).status).toBe(200);
      expect((await cara.get(`/cases/${C}`)).status).toBe(200);
      expect((await priya.get('/tower')).body).toContain('events behind');
    } finally { await t.close(); }
  });
});
