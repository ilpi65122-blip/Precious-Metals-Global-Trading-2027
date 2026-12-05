// Server-rendered pages. SYNTHETIC DEMO on every screen. Design: BLUEPRINT.md ch. 8, design review 3.4.
import { html, Safe } from './html.js';
import type { Actor } from '../engine/actor.js';
import type { GlobalCan } from '../engine/transitions.js';
import type { CaseView, ClockView, MemberView } from '../reads.js';

export interface PageCtx { actor: Actor | null; can: GlobalCan | null; clock: ClockView | null; path: string }

function page(title: string, body: Safe, ctx: PageCtx, opts: { publicPage?: boolean } = {}): string {
  const a = ctx.actor;
  const nav: Array<[string, string]> = [];
  if (a && ctx.can) {
    if (ctx.can.viewTower) nav.push(['/tower', 'Control tower']);
    else nav.push(['/desk', a.orgKind === 'platform' ? 'Review queue' : 'Trade desk']);
    if (ctx.can.revokeMembers) nav.push(['/org', 'Organization console']);
  }
  const top = a
    ? html`<header class="topbar" role="banner">
        <div class="who"><span class="marker">SYNTHETIC DEMO</span>
          <span>·</span><span data-testid="person">${a.name}</span>
          <span>·</span><span data-testid="org">${a.orgName} (${a.orgLetter})</span></div>
        <div class="who">
          ${ctx.clock ? html`<span class="clock" data-testid="clock">Clock ${ctx.clock.label}</span>` : ''}
          <form method="post" action="/sign-out"><button class="linklike" type="submit">Sign out</button></form>
        </div>
      </header>
      <nav class="main" aria-label="Main">${nav.map(([href, label]) => html`<a href="${href}" ${ctx.path === href ? new Safe('aria-current="page"') : ''}>${label}</a>`)}
      </nav>`
    : html`<header class="topbar" role="banner">
        <div class="who"><a href="/" style="font-weight:700;text-decoration:none">PMGT 2027</a> <span class="marker">SYNTHETIC DEMO</span></div>
        <div class="actions"><a class="btn secondary" href="/request-access">Request access</a><a class="btn" href="/sign-in">Sign in</a></div>
      </header>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html`${title}`} · PMGT 2027 · Synthetic demo</title><link rel="stylesheet" href="/static/app.css"></head>
<body><a class="skip" href="#main">Skip to content</a>${top}
<main id="main" tabindex="-1">${body}</main>
<footer>Synthetic demo with fictional people, organizations and cases. No real data, prices, trades or messages.${opts.publicPage ? '' : ' Local only.'}</footer>
</body></html>`;
}

const statusTag = (s: string) => html`<span class="status status-${s.replace(/\s+/g, '-')}">${s}</span>`;

export function ribbon(c: CaseView): Safe {
  const sep = html`<span class="sep" aria-hidden="true">·</span>`;
  return html`<div class="ribbon" role="status" aria-label="Case ribbon" data-testid="ribbon">
    <span>${c.id}</span>${sep}${statusTag(c.status)}${sep}<span>${c.responsible}</span>${sep}
    <span>${c.nextAction}</span>${sep}<span>${c.deadline ?? '—'}</span>${sep}<span>v${c.version}</span>${sep}<span>gaps ${c.gaps}</span></div>`;
}

export function publicPage(ctx: PageCtx): string {
  return page('Welcome', html`
    <figure class="hero">
      <img src="/static/sunset-waterfront.png" width="1672" height="941"
        alt="Illustration: two gold-coloured bars and a silver-coloured ingot in front of a city waterfront at sunset.">
      <figcaption>Illustration only. Not inventory, not a supplier, not an office.</figcaption>
    </figure>
    <h1>PMGT 2027</h1>
    <p class="lead">A proposed wholesale quotation service for invited bullion buyers and suppliers. Demo with synthetic data.</p>
    <ul class="public-links" aria-label="On this page">
      <li><a href="#how-it-works">How it works</a></li><li><a href="#eligibility">Eligibility</a></li>
      <li><a href="#service-boundaries">Service boundaries</a></li><li><a href="#contact">Contact</a></li></ul>
    <div class="sections">
      <section id="how-it-works" aria-labelledby="h-how"><h2 id="h-how">How it works</h2>
        <p>Placeholder. In this demo a buyer opens a case; later steps (request, private quotes, comparison, discussion) come in the next builds.</p></section>
      <section id="eligibility" aria-labelledby="h-elig"><h2 id="h-elig">Eligibility</h2>
        <p>Placeholder. Who may take part is not decided. The demo uses fictional, pre-approved organizations only.</p></section>
      <section id="service-boundaries" aria-labelledby="h-bound"><h2 id="h-bound">Service boundaries</h2>
        <p>Placeholder. The demo places no orders, holds no metal or money and gives no advice. Legal status is open and not reviewed.</p></section>
      <section id="contact" aria-labelledby="h-contact"><h2 id="h-contact">Contact</h2>
        <p>Placeholder. There is no contact channel in this demo; nothing is sent.</p></section>
    </div>`, ctx, { publicPage: true });
}

export function requestAccessPage(ctx: PageCtx): string {
  return page('Request access', html`<h1>Request access</h1>
    <div class="info" role="status">This is a synthetic demo. Request access is not active: nothing is sent and nothing is stored.</div>
    <p><a href="/">Back to the start page</a> · <a href="/sign-in">Sign in as a synthetic person</a></p>`, ctx, { publicPage: true });
}

export function signInPage(ctx: PageCtx, people: any[], ended: boolean): string {
  return page('Sign in', html`<h1>Sign in</h1>
    ${ended ? html`<div class="alert" role="alert" data-testid="ended">Your access has ended.</div>` : ''}
    <p>No passwords: this is a synthetic demo. Pick a person; their organization becomes the active organization.</p>
    <form method="post" action="/sign-in">
      <ul class="persona-list" aria-label="Synthetic people">
        ${people.map((p) => html`<li><button type="submit" name="persona" value="${p.persona_key}" class="${p.status === 'revoked' ? 'dim' : ''}">
          ${p.display_name}<span class="meta">${p.org_name} (${p.letter}) · ${p.title}${p.status === 'revoked' ? ' · access ended' : ''}</span></button></li>`)}
      </ul>
    </form>`, ctx, { publicPage: true });
}

export function deskPage(ctx: PageCtx, cases: CaseView[], idemKey: string, message?: string): string {
  const a = ctx.actor!;
  return page('Trade desk', html`<h1>${a.orgKind === 'trading' && a.permissions.includes('rfq.create') ? 'Trade desk' : 'Trade desk'}</h1>
    ${message ? html`<div class="alert" role="alert">${message}</div>` : ''}
    ${ctx.can?.openCase ? html`<form method="post" action="/desk/cases" class="actions" style="margin-bottom:1rem">
        <input type="hidden" name="idempotencyKey" value="${idemKey}">
        <button type="submit">Open a new case as ${a.orgName} (${a.orgLetter})</button></form>` : ''}
    ${cases.length === 0 ? html`<p class="empty" data-testid="no-cases">No cases</p>` : html`
      <table class="data"><caption class="sr-only">Your cases</caption>
        <thead><tr><th scope="col">Case</th><th scope="col">Status</th><th scope="col">Responsible</th><th scope="col">Next action</th><th scope="col">Gaps</th></tr></thead>
        <tbody>${cases.map((c) => html`<tr>
          <td data-label="Case"><a href="/cases/${c.id}">${c.id}</a></td><td data-label="Status">${statusTag(c.status)}</td>
          <td data-label="Responsible">${c.responsible}</td><td data-label="Next action">${c.nextAction}</td><td data-label="Gaps">${c.gaps}</td></tr>`)}
        </tbody></table>`}
    <p class="note">JARVIS: not built yet (m5). Requests, quotes, comparison and discussion come in m2 to m4.</p>`, ctx);
}

export function placeholderDesk(ctx: PageCtx): string {
  return page('Review queue', html`<h1>Review queue</h1><p class="empty" data-testid="nothing-yet">Nothing here yet: the review queue comes later.</p>`, ctx);
}

export function casePage(ctx: PageCtx, c: CaseView, can: { cancel: boolean }, message?: string): string {
  const a = ctx.actor!;
  return page(c.id, html`${ribbon(c)}<h1>Case ${c.id}</h1>
    ${message ? html`<div class="alert" role="alert">${message}</div>` : ''}
    <dl class="panel">
      <dt>Status</dt><dd>${statusTag(c.status)}</dd>
      <dt>Next action</dt><dd>${c.nextAction}</dd>
      <dt>Request terms</dt><dd>None yet. The request (lot, delivery, deadlines, invitations) comes in m2.</dd>
    </dl>
    ${can.cancel ? html`<form method="post" action="/cases/${c.id}/cancel" class="panel">
        <h2>Cancel this case</h2><p class="note">A cancelled case is final.</p>
        <input type="hidden" name="expectedVersion" value="${c.version}">
        <label for="cancel-reason">Reason (optional)</label>
        <input id="cancel-reason" type="text" name="reason" maxlength="500">
        <p><button type="submit" class="danger">Cancel case as ${a.orgName} (${a.orgLetter})</button></p></form>` : ''}
    <p><a href="/desk">Back to the trade desk</a></p>`, ctx);
}

export function orgPage(ctx: PageCtx, members: MemberView[], message?: string, info?: string): string {
  const a = ctx.actor!;
  return page('Organization console', html`<h1>Organization console: ${a.orgName} (${a.orgLetter})</h1>
    ${message ? html`<div class="alert" role="alert">${message}</div>` : ''}${info ? html`<div class="info" role="status">${info}</div>` : ''}
    <table class="data"><caption class="sr-only">Members of ${a.orgName}</caption>
      <thead><tr><th scope="col">Member</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
      <tbody>${members.map((m) => html`<tr>
        <td data-label="Member">${m.name}</td><td data-label="Role">${m.title}</td>
        <td data-label="Status">${statusTag(m.status)}${m.revokeReason ? html`<br><span class="note">Reason: ${m.revokeReason}</span>` : ''}</td>
        <td data-label="Action">${m.status === 'active' && m.userId !== a.userId ? html`
          <form method="post" action="/org/members/${m.membershipId}/revoke" class="inline-form">
            <input type="hidden" name="expectedVersion" value="${m.version}">
            <div><label for="reason-${m.membershipId}">Reason for revoking ${m.name}</label>
            <input id="reason-${m.membershipId}" type="text" name="reason" required maxlength="500"></div>
            <button type="submit" class="danger">Revoke as ${a.orgName} (${a.orgLetter})</button></form>` : m.userId === a.userId ? 'You' : '—'}</td></tr>`)}
      </tbody></table>
    <p class="note">Revoking ends the member's access at their next request. Their cases stay; their assignments end.</p>`, ctx);
}

export function towerPage(ctx: PageCtx, cases: any[], deniedCount: number, message?: string): string {
  return page('Control tower', html`<h1>Control tower</h1>
    ${message ? html`<div class="alert" role="alert">${message}</div>` : ''}
    <p class="info">No prices, terms, notes or messages here.</p>
    ${cases.length === 0 ? html`<p class="empty">No cases</p>` : html`
    <table class="data"><caption class="sr-only">Case metadata</caption>
      <thead><tr><th scope="col">Case</th><th scope="col">Status</th><th scope="col">Responsible</th><th scope="col">Deadline</th><th scope="col">Gaps</th><th scope="col">Stalled</th></tr></thead>
      <tbody>${cases.map((c) => html`<tr><td data-label="Case">${c.caseId}</td><td data-label="Status">${statusTag(c.status)}</td>
        <td data-label="Responsible">${c.responsible}</td><td data-label="Deadline">${c.deadline ?? '—'}</td>
        <td data-label="Gaps">${c.gaps}</td><td data-label="Stalled">${c.stalled ? 'yes' : 'no'}</td></tr>`)}</tbody></table>`}
    <p>Denied requests: <strong data-testid="denied-count">${deniedCount}</strong> · <a href="/tower/audit">View audit metadata</a></p>
    <p class="note">JARVIS: not built yet (m5). Events behind, drafts pending, pause and resume: not built yet (m5).</p>
    <section class="panel" aria-labelledby="demo-panel"><h2 id="demo-panel">Demo panel</h2>
      <p>Demo clock: <strong>${ctx.clock?.label}</strong> (version ${ctx.clock?.version})</p>
      <form method="post" action="/tower/clock" class="inline-form">
        <input type="hidden" name="expectedVersion" value="${ctx.clock?.version}">
        <div><label for="hours">Move the clock forward (hours)</label>
        <select id="hours" name="hours"><option value="1">1 hour</option><option value="6">6 hours</option><option value="24" selected>24 hours</option><option value="48">48 hours</option></select></div>
        <button type="submit">Move clock forward</button></form>
      <form method="post" action="/tower/reset" style="margin-top:1rem">
        <p class="note">Reset drops and rebuilds the demo database from the seed. The audit history does not survive a reset.</p>
        <button type="submit" class="danger">Reset the demo to the seed</button></form>
    </section>`, ctx);
}

export function towerAuditPage(ctx: PageCtx, events: any[], deniedCount: number): string {
  return page('Audit metadata', html`<h1>Audit metadata</h1><p class="info">Metadata only: actor, action, time and result. No terms, reasons or contents.</p>
    <p>Denied requests: ${deniedCount}</p>
    ${events.length === 0 ? html`<p class="empty">No events</p>` : html`<table class="data"><caption class="sr-only">Audit metadata</caption>
      <thead><tr><th scope="col">Time</th><th scope="col">Actor</th><th scope="col">Action</th><th scope="col">Case</th><th scope="col">Result</th></tr></thead>
      <tbody>${events.map((e) => html`<tr><td data-label="Time">${e.atLabel}</td><td data-label="Actor">${e.actor} (${e.actorOrg})</td>
        <td data-label="Action">${e.action}</td><td data-label="Case">${e.caseId ?? '—'}</td><td data-label="Result">${e.result}</td></tr>`)}</tbody></table>`}
    <p><a href="/tower">Back to the control tower</a></p>`, ctx);
}

export function notFoundPage(ctx: PageCtx): string {
  return page('Not found', html`<h1>Not found</h1><p>There is nothing here, or you do not have access.</p><p><a href="/desk">Go to your desk</a></p>`, ctx);
}

export function errorPage(ctx: PageCtx, status: number, message: string): string {
  return page('Not possible', html`<h1>Not possible (${status})</h1><div class="alert" role="alert">${message}</div><p><a href="/desk">Go to your desk</a></p>`, ctx);
}
