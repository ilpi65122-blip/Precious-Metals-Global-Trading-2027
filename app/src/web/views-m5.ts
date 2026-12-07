// m5 screens: the JARVIS panel on a case (design review 3.4 "Step 4: JARVIS explains and drafts the correction"),
// the desk's queue line and notification previews, and the operator's health card. SYNTHETIC DEMO.
// JARVIS is simulated: rule-based sentences, no AI model. It never ranks, recommends, sends or calculates.
import { html, Safe } from './html.js';
import type { CaseCan } from '../engine/transitions.js';
import type { JarvisCase, JarvisHealth, JarvisQueue, JarvisTask } from '../reads-m5.js';
import type { CaseView } from '../reads.js';
import type { PageCtx } from './views.js';

const STATE: Record<string, string> = { online: 'online', offline: 'offline (the worker program is not running)', paused: 'paused by the operator' };
const banner = html`<p class="jv-banner" data-testid="jv-banner">SYNTHETIC DEMO · SIMULATED JARVIS · rule-based · not advice</p>`;

function task(c: CaseView, t: JarvisTask, can: CaseCan | null, me: string): Safe {
  return html`<article class="jv-task ${t.status === 'current' ? '' : 'stale'}" data-testid="jv-task" data-kind="${t.kind}">
    <h3>${t.title} <span class="chip ${t.status === 'current' ? 'built' : 'later'}">${t.status}</span></h3>
    <p class="note">JARVIS ${t.agent === 'orchestrator' ? 'orchestrator' : t.agent} · written ${t.at}${t.status === 'out of date' ? ' · a quote changed since: read it as history' : t.status === 'closed' ? ' · the request is closed' : ''}</p>
    <ol class="jv-lines">${t.lines.map((l) => html`<li><span>${l.text}</span> <span class="jv-cites">${l.cites.map((x) => html`<span class="chip cite">${x}</span>`)}</span></li>`)}</ol>
    ${t.drafts.map((d) => html`<div class="jv-draft" data-testid="jv-draft" data-status="${d.status}">
      <h4>Draft for your review · from JARVIS 02, to ${d.to} <span class="chip cite">source: ${d.cite}</span> <span class="chip ${d.status === 'pending' ? 'next' : d.status === 'approved' ? 'built' : 'later'}">${d.status}</span></h4>
      ${d.status === 'pending' && can?.decideDraft ? html`
        <form method="post" action="/cases/${c.id}/jarvis/drafts/${d.id}/approve" class="jv-form">
          <input type="hidden" name="expectedVersion" value="${c.version}">
          <label for="jd-${d.id}">Text to ${d.to} (you can edit it; 1 to 500 characters)</label>
          <textarea id="jd-${d.id}" name="body" rows="4" required maxlength="500">${d.body}</textarea>
          <p class="note">Reviewer: you. Approving requests the correction through the normal rule (the same as "Request missing information") and shows ${d.to} your text as the reason. Nothing is sent outside the demo.</p>
          <div class="actions"><button type="submit">Approve and request correction as ${me}</button>
            <button type="submit" class="ghost" formaction="/cases/${c.id}/jarvis/drafts/${d.id}/reject" formnovalidate>Reject this draft</button></div></form>`
      : html`<blockquote>${d.finalBody ?? d.body}</blockquote>
        <p class="note">${d.status === 'approved' ? `Approved by you at ${d.decidedAt}: the correction was requested with this text.`
          : d.status === 'rejected' ? `Rejected by you at ${d.decidedAt}. Nothing was requested.`
          : d.status === 'blocked' ? `Blocked at ${d.decidedAt}: ${d.to} no longer has access. Nothing was requested.`
          : d.status === 'superseded' ? 'Superseded: the quote changed or was already returned. Nothing can be requested with this draft.'
          : 'Waiting for the reviewer.'}</p>`}
    </div>`)}
  </article>`;
}

/** The JARVIS panel on the buyer's case page. */
export function buyerPanel(ctx: PageCtx, c: CaseView, can: CaseCan, j: JarvisCase): Safe {
  const a = ctx.actor!; const me = `${a.orgName} (${a.orgLetter})`;
  const ask = !can.askJarvis ? ''
    : !j.ask ? html`<p class="note" data-testid="jv-ask-blocked">To ask JARVIS for an explanation, mark the comparison as reviewed first: JARVIS explains exactly what you reviewed.</p>`
    : !j.ask.asked ? html`<form method="post" action="/cases/${c.id}/jarvis/explain" class="actions">
        <input type="hidden" name="expectedVersion" value="${c.version}"><input type="hidden" name="snapshotId" value="${j.ask.snapshotId}">
        <button type="submit" data-testid="jv-ask">Ask JARVIS to explain ${j.ask.label} as ${me}</button></form>`
    : !j.ask.answered ? html`<p class="info" role="status" data-testid="jv-waiting">Asked about ${j.ask.label} at ${j.ask.asked}. ${j.jarvis === 'online' ? 'JARVIS answers within a few seconds.' : `JARVIS is ${STATE[j.jarvis]}: the answer comes when it runs again. Everything else works by hand.`} <a href="/cases/${c.id}#h-jarvis">Reload</a></p>`
    : '';
  return html`<section class="card jv" aria-labelledby="h-jarvis">${banner}
    <h2 id="h-jarvis">JARVIS</h2>
    <p class="note">JARVIS explains and drafts for you, from what you may read on this case. It never puts one supplier above another, never sends anything, and never calculates: every figure is the server's. JARVIS is <strong data-testid="jv-state">${STATE[j.jarvis]}</strong>.</p>
    ${ask}
    ${j.tasks.length ? j.tasks.map((t) => task(c, t, can, me)) : html`<p class="note">Nothing from JARVIS on this case yet.</p>`}
  </section>`;
}

/** The supplier's own slice: completeness checks of their own revisions only. */
export function supplierPanel(c: CaseView, j: JarvisCase): Safe {
  return html`<section class="card jv" aria-labelledby="h-jarvis">${banner}
    <h2 id="h-jarvis">JARVIS · your completeness check</h2>
    <p class="note">JARVIS reads only your own quote here. It never sees or tells you anything about another supplier, the buyer's comparison or the buyer's notes. JARVIS is <strong data-testid="jv-state">${STATE[j.jarvis]}</strong>.</p>
    ${j.tasks.length ? j.tasks.map((t) => task(c, t, null, '')) : html`<p class="note">Nothing from JARVIS on this case yet.</p>`}
  </section>`;
}

/** Trade desk: the queue line and the person's notification previews. */
export function deskCard(q: JarvisQueue): Safe {
  return html`<div class="card jv-desk"><h3>JARVIS queue</h3>
    <p data-testid="jv-queue"><strong>${q.total} for you</strong>${q.total ? ` (${q.parts})` : ''} · JARVIS: ${STATE[q.jarvis]}</p>
    <p class="note">Simulated, rule-based. Open a case to read its tasks.</p>
    <h3>Notification previews</h3>
    ${q.previews.length ? html`<ul class="jv-previews" data-testid="previews">${q.previews.map((p) => html`<li><span class="t">${p.at}</span> <a href="/cases/${p.caseId}">${p.caseId}</a> · ${p.body}</li>`)}</ul>`
      : html`<p class="note">None.</p>`}
    <p class="note">Previews only: nothing is sent by email, text or any other channel.</p></div>`;
}

/** Control tower: counts and the pause switch. No JARVIS text. */
export function towerCard(h: JarvisHealth, canPause: boolean): Safe {
  return html`<section class="card" aria-labelledby="h-jv-health"><h2 id="h-jv-health">JARVIS health</h2>
    <p data-testid="jv-health">JARVIS: <strong>${STATE[h.state]}</strong> · events behind ${h.eventsBehind} · drafts pending ${h.draftsPending} · refused posts ${h.refused} · tasks written ${h.tasks}</p>
    <p class="note">Simulated, rule-based; a separate program with a token and no database access. Counts only: no JARVIS text, prices or names here.</p>
    ${canPause ? html`<form method="post" action="/tower/jarvis" class="actions">
      ${h.state === 'paused' ? html`<button type="submit" name="do" value="resume">Resume JARVIS</button>` : html`<button type="submit" name="do" value="pause" class="danger">Pause JARVIS</button>`}</form>
      <p class="note">While JARVIS is paused or offline, every step still works by hand; its events wait and are read when it runs again.</p>` : ''}
  </section>`;
}
