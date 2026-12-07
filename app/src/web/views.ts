// Server-rendered pages. SYNTHETIC DEMO on every screen. Look: "Hallmark" (dark, gold light, motion), chosen by the
// owner on 5 Dec 2026 ("like Diesel but more unique and spontaneous"). Rules: BLUEPRINT.md ch. 8, design review 3.4.
import { html, Safe } from './html.js';
import type { Actor } from '../engine/actor.js';
import type { GlobalCan } from '../engine/transitions.js';
import { clockLabel, type CaseView, type ClockView, type MemberView } from '../reads.js';

export interface PageCtx { actor: Actor | null; can: GlobalCan | null; clock: ClockView | null; path: string }

const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
export const when = (ctx: PageCtx, iso?: string | null) => (iso && ctx.clock ? clockLabel(new Date(ctx.clock.epoch), new Date(iso)).label : '—');

/** Decorative hallmark seal: a slowly turning ring of words around a monogram. */
export function seal(words = 'SYNTHETIC DEMO · INVITED QUOTES · PRIVATE BY DESIGN · '): Safe {
  return html`<div class="seal" aria-hidden="true"><svg viewBox="0 0 120 120">
    <defs><path id="sealpath" d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0"/>
      <radialGradient id="sealg" cx="35%" cy="30%"><stop offset="0" stop-color="#F7DFA8"/><stop offset=".55" stop-color="#C99A4E"/><stop offset="1" stop-color="#6E4A1A"/></radialGradient></defs>
    <circle cx="60" cy="60" r="57" fill="none" stroke="rgba(233,194,122,.45)" stroke-dasharray="2 4"/>
    <g class="ring"><text><textPath href="#sealpath">${words}</textPath></text></g>
    <circle cx="60" cy="60" r="30" fill="url(#sealg)"/>
    <circle cx="60" cy="60" r="25" fill="none" stroke="rgba(14,22,28,.45)"/>
    <text x="60" y="58" text-anchor="middle" style="fill:#2A1D08;font:800 15px var(--font);letter-spacing:1px">PMGT</text>
    <text x="60" y="72" text-anchor="middle" style="fill:#2A1D08;font:700 9px var(--font);letter-spacing:2px">2027</text>
  </svg></div>`;
}

/** Decorative backdrop on every page: drifting gold light, a moving vault floor in perspective and rising gold dust.
 *  Positions are fixed numbers (no randomness), so every render is the same. */
const DUST = Array.from({ length: 18 }, (_, i) => {
  const x = (i * 37 + 11) % 100, d = ((i * 7) % 11) * 0.9, t = 11 + ((i * 5) % 9), s = 2 + (i % 3);
  return `<i style="--x:${x}%;--d:-${d.toFixed(1)}s;--t:${t}s;--s:${s}px"></i>`;
}).join('');
const VAULT = `<div class="vault" aria-hidden="true"><span class="vg v1"></span><span class="vg v2"></span><span class="vg v3"></span><span class="dial"><i></i><i></i><i></i></span><span class="dust">${DUST}</span></div>`;

export function page(title: string, body: Safe, ctx: PageCtx, opts: { publicPage?: boolean } = {}): string {
  const a = ctx.actor;
  const nav: Array<[string, string]> = [];
  if (a && ctx.can) {
    if (ctx.can.viewTower) nav.push(['/tower', 'Control tower']);
    else nav.push(['/desk', a.orgKind === 'platform' ? 'Review queue' : 'Trade desk']);
    if (ctx.can.revokeMembers) nav.push(['/org', 'Organization console']);
  }
  const brand = html`<a class="brand" href="/"><span class="mark" aria-hidden="true"></span><span>PMGT 2027</span></a>`;
  const top = a
    ? html`<header class="topbar" role="banner"><div class="wrap">
        <div class="who">${brand}<span class="marker">SYNTHETIC DEMO</span>
          <span class="dot">·</span><span class="avatar" aria-hidden="true">${initials(a.name)}</span><span data-testid="person">${a.name}</span>
          <span class="dot">·</span><span data-testid="org">${a.orgName} (${a.orgLetter})</span></div>
        <div class="who">
          ${ctx.clock ? html`<span class="clock" data-testid="clock">Clock ${ctx.clock.label}</span>` : ''}
          <form method="post" action="/sign-out"><button class="linklike" type="submit">Sign out</button></form>
        </div></div>
        <nav class="main" aria-label="Main"><div class="wrap">${nav.map(([href, label]) => html`<a href="${href}" ${ctx.path === href ? new Safe('aria-current="page"') : ''}>${label}</a>`)}</div></nav>
      </header>`
    : html`<header class="topbar" role="banner"><div class="wrap">
        <div class="who">${brand}<span class="marker">SYNTHETIC DEMO</span></div>
        <div class="actions"><a class="btn ghost" href="/request-access">Request access</a><a class="btn" href="/sign-in">Sign in</a></div>
      </div></header>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0E161C">
<title>${html`${title}`} · PMGT 2027 · Synthetic demo</title><link rel="stylesheet" href="/static/app.css?v=m3b"><link rel="stylesheet" href="/static/vault.css?v=m3a">
<script src="/static/light.js?v=m3b" defer></script></head>
<body class="${opts.publicPage ? 'public' : 'working'}"><a class="skip" href="#main">Skip to content</a>${VAULT}${top}
<main id="main" tabindex="-1" class="${opts.publicPage ? '' : 'work'}">${body}</main>
<footer><div class="wrap"><span>Synthetic demo with fictional people, organizations and cases. No real data, prices, trades or messages.${opts.publicPage ? '' : ' Local only.'}</span>
<span>PMGT 2027 · proposed service · legal status not reviewed</span></div></footer>
</body></html>`;
}

export const statusTag = (s: string) => html`<span class="status status-${s.replace(/\s+/g, '-')}">${s}</span>`;

export function ribbon(c: CaseView, ctx?: PageCtx): Safe {
  const sep = html`<span class="sep" aria-hidden="true">·</span>`;
  return html`<div class="ribbon" role="status" aria-label="Case ribbon" data-testid="ribbon">
    <span>${c.id}</span>${sep}${statusTag(c.status)}${sep}<span>${c.responsible}</span>${sep}
    <span>${c.nextAction}</span>${sep}<span>${ctx ? when(ctx, c.deadline) : c.deadline ?? '—'}</span>${sep}<span>v${c.version}</span>${sep}<span>gaps ${c.gaps}</span></div>`;
}

export const ICON = {
  lock: new Safe('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>'),
  scale: new Safe('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3v18M5 21h14M6 7h12M6 7l-3 7a3 3 0 0 0 6 0L6 7zm12 0-3 7a3 3 0 0 0 6 0l-3-7z"/></svg>'),
  gap: new Safe('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 6h6M14 6h6M4 12h16M4 18h4M12 18h8"/><circle cx="12" cy="6" r="1.5"/></svg>'),
  trail: new Safe('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="6" cy="6" r="2"/><circle cx="18" cy="12" r="2"/><circle cx="6" cy="18" r="2"/><path d="M8 6h4a4 4 0 0 1 4 4M16 14a4 4 0 0 1-4 4H8"/></svg>'),
};

export function publicPage(ctx: PageCtx): string {
  const steps: Array<[string, string, string, string]> = [
    ['Open a case', 'A buyer opens a case. Every later step hangs on it: status, who acts next, version and an audit trail.', 'built', 'Built (m1)'],
    ['Request and invite', 'The buyer describes the lot (mass, fineness, delivery, deadlines) and invites named suppliers.', 'built', 'Built (m2)'],
    ['Quote in private', 'Each supplier quotes privately. Nobody sees another supplier, their price or the invitation list.', 'built', 'Built (m2)'],
    ['Compare and correct', 'Like-for-like comparison. Missing costs show as gaps, never as zero; the buyer can ask for a correction.', 'built', 'Built (m3)'],
    ['Open a discussion', 'The buyer opens one private discussion with one supplier. It is not an order and moves no money.', 'next', 'Comes in m4'],
  ];
  const workspaces: Array<[string, string, string, string]> = [
    ['Buyer desk', 'Cases, requests, comparison and the decision to open a discussion.', 'built', 'm3: requests, quotes, comparison'],
    ['Supplier desk', 'Invitations and the supplier\'s own quotes. Never competitors.', 'built', 'm3: invitations, own quotes, corrections'],
    ['Deal room', 'One private room per request: thread, agenda, private notes.', 'next', 'm4'],
    ['Organization console', 'Members of one\'s own organization; revoke access.', 'built', 'm1: minimal'],
    ['Operations desk', 'Control tower with case metadata only.', 'built', 'm1: control tower'],
    ['Review queue', 'Organization review by two independent reviewers.', 'later', 'Later'],
    ['Billing desk', 'Disabled: pricing and commissions are not decided.', 'later', 'Later, disabled'],
    ['Platform console', 'Service settings and role templates.', 'later', 'Later'],
  ];
  const specialists = ['Intake', 'Specification', 'Discovery', 'Comparison', 'Org review', 'Identity', 'Screening', 'Provenance',
    'Room summary', 'Translation', 'Logistics', 'Disputes', 'Membership', 'Billing', 'Analytics', 'Support'];
  const roadmap: Array<[string, string, string]> = [
    ['m1', 'Spine', 'Identity, cases, engine, audit'], ['m2', 'Requests and quotes', 'Private quotes, revisions'],
    ['m3', 'Compare and correct', 'Gaps, corrections'], ['m4', 'Discussion room', 'One room per request'],
    ['m5', 'JARVIS (simulated)', 'Explains and drafts, never decides'], ['m6', 'Release check', 'Full walk on both databases'],
  ];
  const words = ['Invited buyers', 'Private quotes', 'Gaps never zero', 'Every step audited', 'One discussion per request', 'No orders', 'No funds', 'Synthetic data only'];
  return page('Welcome', html`
    <section class="hero hero3d" aria-labelledby="hero-title">
      <span class="glow g1" aria-hidden="true"></span><span class="glow g2" aria-hidden="true"></span>
      <div class="hero-grid">
        <div class="copy">
          <p class="eyebrow">PMGT 2027 · wholesale bullion</p>
          <h1 id="hero-title"><span>Bullion quotes,</span> <span class="molten">kept private.</span></h1>
          <p class="lead">A proposed wholesale quotation service for invited bullion buyers and suppliers. Demo with synthetic data.</p>
          <div class="actions"><a class="btn" href="/sign-in">Sign in to the demo</a><a class="btn ghost" href="/request-access">Request access</a></div>
          <ul class="public-links" aria-label="On this page">
            <li><a href="#how-it-works">How it works</a></li><li><a href="#eligibility">Eligibility</a></li>
            <li><a href="#service-boundaries">Service boundaries</a></li><li><a href="#contact">Contact</a></li></ul>
        </div>
        <div class="stage3d">
          <figure class="plate3d">
            <img src="/static/sunset-waterfront.png" width="1672" height="941"
              alt="Illustration: two gold-coloured bars and a silver-coloured ingot in front of a city waterfront at sunset.">
            <figcaption>Illustration only. Not inventory, not a supplier, not an office.</figcaption>
          </figure>
          <ul class="punches" aria-label="Sample hallmarks (synthetic)">
            <li class="p-shield">PMGT</li><li class="p-oval">999.0</li><li class="p-rect">1,000 g</li><li class="p-oct">SYN</li><li class="p-round">27</li></ul>
          <p class="punch-note">Sample hallmarks for the demo. Synthetic: not a real bar, assay or certificate.</p>
        </div>
      </div>
    </section>
    <div class="marquee" aria-hidden="true"><div class="track">${[...words, ...words].map((w) => html`<span>${w}</span>`)}</div></div>

    <section class="section" id="how-it-works" aria-labelledby="h-how"><div class="wrap">
      <p class="eyebrow">How it works</p>
      <h2 id="h-how">From one request to one private discussion.</h2>
      <p class="lede">Five steps, one case. Each step is built in its own stage of this demo; the label on each bar says where it stands today.</p>
      <ol class="steps">${steps.map(([t, d, k, l]) => html`<li class="bar reveal"><h3>${t}</h3><p>${d}</p><span class="chip ${k}">${l}</span></li>`)}</ol>
    </div></section>

    <section class="section" aria-labelledby="h-motion"><div class="wrap">
      <p class="eyebrow">The vault, in motion</p>
      <h2 id="h-motion">One bar, one quote, one case.</h2>
      <p class="lede">Three moving pictures of what the demo is about. Everything in them is a sample with synthetic labels: no prices, no stock, no real supplier.</p>
      <div class="showcase">
        <figure class="show"><div class="show-stage bar-stage" aria-hidden="true">
            <div class="bar3d"><span class="f top"><b>PMGT</b><small>1,000 g · 999.0</small><small>SYNTHETIC</small></span>
              <span class="f front"></span><span class="f back"></span><span class="f left"></span><span class="f right"></span><span class="f bottom"></span></div>
            <span class="bar-shadow"></span></div>
          <figcaption><b>The bar in the round.</b> A sample bar turns under the vault light. The stamp says what every lot in the demo is: synthetic.</figcaption></figure>
        <figure class="show"><div class="show-stage layer-stage" aria-hidden="true">
            <div class="layers">
              <span class="layer l1"><b>Audit event</b><small>who · what · when</small></span>
              <span class="layer l2"><b>Gaps</b><small>freight · insurance · tax</small></span>
              <span class="layer l3"><b>Delivery</b><small>region · window</small></span>
              <span class="layer l4"><b>Lot</b><small>mass · fineness</small></span>
            </div></div>
          <figcaption><b>One quote, taken apart.</b> The layers of a private quote lift away and settle again. Labels only, no values.</figcaption></figure>
        <figure class="show wide"><div class="show-stage pour-stage" aria-hidden="true">
            <div class="mould"><span class="melt"></span>
              <ol class="marks"><li>Open case</li><li>Request</li><li>Private quotes</li><li>Compare</li><li>Discussion</li></ol></div></div>
          <figcaption><b>The pour.</b> A case fills step by step, like a mould. In the demo the first four steps are built so far (m1 to m3).</figcaption></figure>
      </div>
    </div></section>

    <section class="section" aria-labelledby="h-private"><div class="wrap">
      <p class="eyebrow">Private by design</p>
      <h2 id="h-private">The rules live in the server and the database, not in the screens.</h2>
      <div class="feature-grid">
        <article class="feature reveal"><div class="icon">${ICON.lock}</div><h3>Each offer stays private</h3>
          <p>A supplier sees only its own quote. Hidden records answer "not found", so they cannot even be guessed.</p><span class="chip built">Built (m2)</span></article>
        <article class="feature reveal"><div class="icon">${ICON.gap}</div><h3>Missing costs are gaps</h3>
          <p>A blank freight, insurance or tax line is shown as a gap and never counted as zero. No total until it is known.</p><span class="chip built">Built (m3)</span></article>
        <article class="feature reveal"><div class="icon">${ICON.scale}</div><h3>Like for like</h3>
          <p>Same unit, same currency, same basis, or no comparison. Prices in the demo are synthetic, never market prices.</p><span class="chip built">Built (m3)</span></article>
        <article class="feature reveal"><div class="icon">${ICON.trail}</div><h3>Every step on the record</h3>
          <p>Every change, and every refused attempt, writes an audit event that cannot be edited or deleted.</p><span class="chip built">Built (m1)</span></article>
      </div>
    </div></section>

    <section class="section" aria-labelledby="h-ws"><div class="wrap">
      <p class="eyebrow">Eight workspaces · planning targets</p>
      <h2 id="h-ws">One place per responsibility.</h2>
      <p class="lede">The eight workspaces come from the earlier outline. Their final roles are not decided; this is what the demo shows of each today.</p>
      <div class="ws-grid">${workspaces.map(([t, d, k, l]) => html`<article class="ws reveal"><h3>${t} <span class="chip ${k}">${l}</span></h3><p>${d}</p></article>`)}</div>
    </div></section>

    <section class="section" aria-labelledby="h-jarvis"><div class="wrap jarvis">
      <div><p class="eyebrow">JARVIS · not built yet (m5)</p>
        <h2 id="h-jarvis">An assistant that explains and drafts. Never decides.</h2>
        <p class="lede">In the demo JARVIS will be simulated and rule-based. It works only within the reader's own permissions, cites what it read,
          never recommends a supplier, never sends anything itself and never calculates prices.</p>
        <p class="note">16 specialists are planning targets from the earlier outline. Names are proposals; roles are not decided.
          The two marked are the ones the demo plans to simulate.</p></div>
      <ul class="orbs" aria-label="16 proposed JARVIS specialists">${specialists.map((n, i) => html`<li class="${i === 1 || i === 3 ? 'on' : ''}"><b>${String(i + 1).padStart(2, '0')}</b>${n}</li>`)}</ul>
    </div></section>

    <section class="section" aria-labelledby="h-bound"><div class="wrap">
      <div class="two">
        <article class="card reveal" id="eligibility" aria-labelledby="h-elig"><p class="eyebrow">Eligibility</p><h2 id="h-elig">Invited organizations only</h2>
          <p>Proposed: buyers and suppliers take part by invitation, as approved organizations. The criteria are not decided.
            This demo uses four fictional, pre-approved trading organizations and a platform team.</p></article>
        <article class="card reveal" id="service-boundaries"><p class="eyebrow">Service boundaries</p><h2 id="h-bound-2">What the demo never does</h2>
          <ul class="checks no"><li>Execute orders or trades</li><li>Hold metal, money or title (no custody, escrow or wallets)</li>
            <li>Move funds or send invoices</li><li>Give investment advice</li><li>Use real market prices or real customer data</li></ul>
          <p class="note" style="margin-top:.8rem">Legal status is open and not reviewed. A narrower scope does not by itself mean any exemption.</p></article>
      </div>
    </div></section>

    <section class="section" aria-labelledby="h-road"><div class="wrap">
      <p class="eyebrow">Build roadmap</p><h2 id="h-road">Where the demo stands.</h2>
      <ol class="roadmap">${roadmap.map(([n, t, d]) => html`<li class="${n === 'm3' ? 'now' : n < 'm3' ? 'done' : ''} reveal"><b>${n}</b><span>${t}</span><small>${n === 'm3' ? 'Now · ' : n < 'm3' ? 'Built · ' : ''}${d}</small></li>`)}</ol>
    </div></section>

    <section class="section" id="contact" aria-labelledby="h-contact" style="padding-bottom:4rem"><div class="wrap">
      <div class="card"><p class="eyebrow">Contact</p><h2 id="h-contact">No contact channel in this demo</h2>
        <p>Nothing on this site sends a message. "Request access" explains this and stores nothing.</p>
        <div class="actions"><a class="btn" href="/sign-in">Try it as a synthetic person</a></div></div>
    </div></section>`, ctx, { publicPage: true });
}

export function requestAccessPage(ctx: PageCtx): string {
  return page('Request access', html`<div class="wrap" style="padding:3rem 1.25rem 4rem;max-width:760px">
    <p class="eyebrow">Request access</p><h1>Not active in this demo</h1>
    <div class="info" role="status">This is a synthetic demo. Request access is not active: nothing is sent and nothing is stored.</div>
    <p class="lede">In a real service this is where an organization would ask to be invited. Who may join is not decided.</p>
    <div class="actions"><a class="btn" href="/sign-in">Sign in as a synthetic person</a><a class="btn ghost" href="/">Back to the start page</a></div></div>`, ctx, { publicPage: true });
}

export function signInPage(ctx: PageCtx, people: any[], ended: boolean): string {
  const groups = new Map<string, any[]>();
  for (const p of people) { const k = `${p.letter}|${p.org_name}`; if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(p); }
  return page('Sign in', html`<div class="wrap" style="padding:2.5rem 1.25rem 3rem">
    <div class="signin-head"><div>
    <p class="eyebrow">Sign in</p><h1>Who are you today?</h1>
    ${ended ? html`<div class="alert" role="alert" data-testid="ended">Your access has ended.</div>` : ''}
    <p class="lede">No passwords: this is a synthetic demo. Pick a person; their organization becomes the active organization.</p></div>
    <div class="assay-stage" aria-hidden="true"><span class="tag-cord"></span><div class="assay"><span class="assay-glare"></span>
      <span class="assay-sub">Assay tag · synthetic</span><b>PMGT 2027</b>
      <span class="assay-rows"><i>No password</i><i>One active organization</i><i>Every step audited</i></span>
      <span class="assay-foot">Demo · not a credential</span></div></div></div>
    <form method="post" action="/sign-in">
      ${[...groups.entries()].map(([k, ps]) => { const [letter, name] = k.split('|'); return html`<section class="org-group" aria-label="${name} (${letter})">
        <h2><span class="crest ${letter}" aria-hidden="true">${letter}</span>${name} (${letter})</h2>
        <ul class="persona-list">${ps.map((p) => html`<li><button type="submit" name="persona" value="${p.persona_key}" class="${p.status === 'revoked' ? 'dim' : ''}">
          <span class="avatar" aria-hidden="true">${initials(p.display_name)}</span>
          <span>${p.display_name}<span class="meta">${p.org_name} (${p.letter}) · ${p.title}${p.status === 'revoked' ? ' · access ended' : ''}</span></span></button></li>`)}</ul></section>`; })}
    </form></div>`, ctx, { publicPage: true });
}

function greeting(ctx: PageCtx) {
  const h = Number(ctx.clock?.time.slice(0, 2) ?? 9);
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function deskPage(ctx: PageCtx, cases: CaseView[], idemKey: string, message?: string): string {
  const a = ctx.actor!;
  const n = (s: string) => cases.filter((c) => c.status === s).length;
  const isBuyer = !!ctx.can?.openCase;
  return page('Trade desk', html`
    <section class="pagehead">${seal('TRADE DESK · ' + a.orgName.toUpperCase() + ' · ')}
      <p class="eyebrow">Trade desk · ${a.orgName} (${a.orgLetter})</p>
      <h1>${greeting(ctx)}, ${a.short}.</h1>
      <p class="lede">${isBuyer ? 'Open a case, write the request, invite suppliers and compare their private quotes side by side and ask for missing information.'
        : 'Cases you are invited to appear here. You see your own quote only, never another supplier.'}</p>
      ${isBuyer ? html`<form method="post" action="/desk/cases" class="actions">
        <input type="hidden" name="idempotencyKey" value="${idemKey}">
        <button type="submit">Open a new case as ${a.orgName} (${a.orgLetter})</button></form>` : ''}
    </section>
    ${message ? html`<div class="alert" role="alert">${message}</div>` : ''}
    <div class="tiles">
      <div class="tile"><span class="k">Your cases</span><span class="n">${cases.length}</span><span class="s">visible to you</span></div>
      <div class="tile"><span class="k">${isBuyer ? 'Draft' : 'To quote'}</span><span class="n">${isBuyer ? n('Draft') : n('Invited to quote')}</span><span class="s">${isBuyer ? 'waiting for a request' : 'waiting for your quote'}</span></div>
      <div class="tile"><span class="k">${isBuyer ? 'Quotes in' : 'Under review'}</span><span class="n">${isBuyer ? n('Quotes under review') : n('Quote under review')}</span><span class="s">${isBuyer ? 'under review' : 'with the buyer'}</span></div>
      <div class="tile"><span class="k">Open gaps</span><span class="n">${cases.reduce((s, c) => s + c.gaps, 0)}</span><span class="s">${isBuyer ? 'not stated by suppliers' : 'blanks in your quotes'}</span></div>
    </div>
    <div class="grid cols-2">
      <div>
        <h2>Cases</h2>
        ${cases.length === 0 ? html`<p class="empty" data-testid="no-cases">No cases</p>` : html`
        <div class="table-wrap"><table class="data"><caption class="sr-only">Your cases</caption>
          <thead><tr><th scope="col">Case</th><th scope="col">Status</th><th scope="col">Responsible</th><th scope="col">Next action</th><th scope="col">Deadline</th><th scope="col">Gaps</th></tr></thead>
          <tbody>${cases.map((c) => html`<tr>
            <td data-label="Case"><a class="case-link" href="/cases/${c.id}">${c.id}</a></td><td data-label="Status">${statusTag(c.status)}</td>
            <td data-label="Responsible">${c.responsible}</td><td data-label="Next action">${c.nextAction}</td><td data-label="Deadline">${when(ctx, c.deadline)}</td><td data-label="Gaps">${c.gaps}</td></tr>`)}
          </tbody></table></div>`}
      </div>
      <aside>
        <div class="card"><h3>What you can do here</h3>
          <ul class="checks">${isBuyer ? html`<li>Open a case, write and publish a request</li><li>Invite approved suppliers; revoke an invitation</li><li>Compare the quotes with their gaps; ask a supplier for a correction</li>` : html`<li>See the cases you are invited to</li><li>Quote, revise before the deadline, or withdraw</li>`}
            <li>See your organization's actions on your cases</li></ul></div>
        <div class="card"><h3>Coming next</h3>
          <p class="note"><span class="chip next">m4</span> One private discussion room</p>
          <p class="note" style="margin:0"><span class="chip later">m5</span> JARVIS: not built yet (m5).</p></div>
      </aside>
    </div>`, ctx);
}

export function placeholderDesk(ctx: PageCtx): string {
  return page('Review queue', html`<section class="pagehead">${seal('REVIEW QUEUE · PLATFORM REVIEW TEAM · ')}
    <p class="eyebrow">Review queue · Platform review team</p><h1>Hello, ${ctx.actor!.short}.</h1>
    <p class="lede">Two independent reviewers will check organizations here.</p></section>
    <p class="empty" data-testid="nothing-yet">Nothing here yet: the review queue comes later.</p>`, ctx);
}

const LIFECYCLE = ['Draft', 'Request issued', 'Quotes under review', 'Discussion open', 'Closed'];
// m3: the two correction states are part of the review step, not an end state.
const REVIEW_STEP = ['Correction requested', 'Revised quote under review'];

export function casePage(ctx: PageCtx, c: CaseView, can: { cancel: boolean }, timeline: any[], message?: string, request?: Safe): string {
  const a = ctx.actor!;
  const ended = !LIFECYCLE.includes(c.status) && !REVIEW_STEP.includes(c.status);
  const idx = REVIEW_STEP.includes(c.status) ? 2 : LIFECYCLE.indexOf(c.status);
  return page(c.id, html`
    <div class="ingot-stage"><section class="ingot" aria-labelledby="case-title"><p class="over">Case · ${c.buyerOrg ?? ''}</p>
      <h1 id="case-title">${c.id}</h1><p class="stamp">${c.status} · version ${c.version} · opened ${when(ctx, c.createdAt)} by ${c.openedBy ?? '—'}</p></section></div>
    ${ribbon(c, ctx)}
    ${message ? html`<div class="alert" role="alert">${message}</div>` : ''}
    <ol class="rail" aria-label="Case lifecycle">${LIFECYCLE.map((s, i) => html`<li class="${i === idx ? 'now' : i < idx ? 'done' : ''}" ${i === idx ? new Safe('aria-current="step"') : ''}>${s}<small>${i === 0 ? 'm1' : i === 1 ? 'm2' : i === 2 ? 'm2–m3' : 'm4'}</small></li>`)}</ol>
    ${ended ? html`<p class="info">This case is ${c.status.toLowerCase()}: final, no further steps.</p>` : ''}
    ${request ?? ''}
    <div class="grid cols-2">
      <div>
        <div class="card"><h2>Case details</h2><dl class="facts">
          <dt>Status</dt><dd>${statusTag(c.status)}</dd>
          <dt>Responsible</dt><dd>${c.responsible}</dd>
          <dt>Next action</dt><dd>${c.nextAction}</dd>
          <dt>Opened</dt><dd>${when(ctx, c.createdAt)} by ${c.openedBy ?? '—'}</dd>
          <dt>Deadline</dt><dd>${when(ctx, c.deadline)}</dd>
          <dt>Open gaps</dt><dd>${c.gaps}</dd>
        </dl></div>
        ${can.cancel ? html`<form method="post" action="/cases/${c.id}/cancel" class="card">
          <h2>Cancel this case</h2><p class="note">A cancelled case is final.</p>
          <input type="hidden" name="expectedVersion" value="${c.version}">
          <label for="cancel-reason">Reason (optional)</label>
          <input id="cancel-reason" type="text" name="reason" maxlength="500">
          <p style="margin:.9rem 0 0"><button type="submit" class="danger">Cancel case as ${a.orgName} (${a.orgLetter})</button></p></form>` : ''}
      </div>
      <aside class="card" aria-labelledby="h-timeline"><h2 id="h-timeline">Timeline</h2>
        <p class="note">Your organization's actions on this case, from the audit trail.</p>
        <ol class="timeline">${timeline.map((e) => html`<li class="${e.result === 'denied' ? 'denied' : ''}"><span class="t">${when(ctx, e.at)}</span>${e.actor} (${e.actorOrg}) · ${e.action}
          ${e.result === 'ok' ? html` · v${e.caseVersion}` : html` · refused (${e.statusCode})`}</li>`)}</ol>
      </aside>
    </div>
    <p><a href="/desk">Back to the trade desk</a></p>`, ctx);
}

export function orgPage(ctx: PageCtx, members: MemberView[], message?: string, info?: string): string {
  const a = ctx.actor!;
  const active = members.filter((m) => m.status === 'active').length;
  return page('Organization console', html`
    <section class="pagehead">${seal('ORGANIZATION CONSOLE · ' + a.orgName.toUpperCase() + ' · ')}
      <p class="eyebrow">Organization console</p><h1><span class="crest ${a.orgLetter}" aria-hidden="true">${a.orgLetter}</span> ${a.orgName} (${a.orgLetter})</h1>
      <p class="lede">Members of your own organization. Revoking ends a member's access at their next click.</p></section>
    ${message ? html`<div class="alert" role="alert">${message}</div>` : ''}${info ? html`<div class="info" role="status">${info}</div>` : ''}
    <div class="tiles">
      <div class="tile"><span class="k">Members</span><span class="n">${members.length}</span><span class="s">in ${a.orgName}</span></div>
      <div class="tile"><span class="k">Active</span><span class="n">${active}</span><span class="s">can sign in</span></div>
      <div class="tile"><span class="k">Revoked</span><span class="n">${members.length - active}</span><span class="s">access ended</span></div>
    </div>
    <div class="table-wrap"><table class="data"><caption class="sr-only">Members of ${a.orgName}</caption>
      <thead><tr><th scope="col">Member</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
      <tbody>${members.map((m) => html`<tr>
        <td data-label="Member"><span class="avatar" aria-hidden="true" style="margin-right:.5rem">${initials(m.name)}</span>${m.name}</td><td data-label="Role">${m.title}</td>
        <td data-label="Status">${statusTag(m.status)}${m.revokeReason ? html`<br><span class="note">Reason: ${m.revokeReason}</span>` : ''}</td>
        <td data-label="Action">${m.status === 'active' && m.userId !== a.userId ? html`
          <form method="post" action="/org/members/${m.membershipId}/revoke" class="inline-form">
            <input type="hidden" name="expectedVersion" value="${m.version}">
            <div><label for="reason-${m.membershipId}">Reason for revoking ${m.name}</label>
            <input id="reason-${m.membershipId}" type="text" name="reason" required maxlength="500"></div>
            <button type="submit" class="danger">Revoke as ${a.orgName} (${a.orgLetter})</button></form>` : m.userId === a.userId ? 'You' : '—'}</td></tr>`)}
      </tbody></table></div>
    <p class="note">Their cases stay; their case assignments end in the same step.</p>`, ctx);
}

export function towerPage(ctx: PageCtx, cases: any[], deniedCount: number, recent: any[], message?: string, extra?: { sample?: Safe; orgs?: Safe }): string {
  const stalled = cases.filter((c) => c.stalled).length;
  return page('Control tower', html`
    <section class="pagehead">${seal('CONTROL TOWER · METADATA ONLY · ')}
      <p class="eyebrow">Operations desk · control tower</p><h1>All quiet on the desk, ${ctx.actor!.short}?</h1>
      <p class="lede">No prices, terms, notes or messages here.</p></section>
    ${message ? html`<div class="alert" role="alert">${message}</div>` : ''}
    <div class="tiles">
      <div class="tile"><span class="k">Cases</span><span class="n">${cases.length}</span><span class="s">on the platform</span></div>
      <div class="tile"><span class="k">Draft</span><span class="n">${cases.filter((c) => c.status === 'Draft').length}</span><span class="s">not yet issued</span></div>
      <div class="tile"><span class="k">Stalled</span><span class="n">${stalled}</span><span class="s">next action &gt; 24 demo h</span></div>
      <div class="tile"><span class="k">Denied requests</span><span class="n" data-testid="denied-count">${deniedCount}</span><span class="s"><a href="/tower/audit">View audit metadata</a></span></div>
    </div>
    <div class="grid cols-2">
      <div>
        <h2>Cases (metadata)</h2>
        ${cases.length === 0 ? html`<p class="empty">No cases</p>` : html`
        <div class="table-wrap"><table class="data"><caption class="sr-only">Case metadata</caption>
          <thead><tr><th scope="col">Case</th><th scope="col">Status</th><th scope="col">Responsible</th><th scope="col">Deadline</th><th scope="col">Gaps</th><th scope="col">Stalled</th></tr></thead>
          <tbody>${cases.map((c) => html`<tr><td data-label="Case"><strong>${c.caseId}</strong></td><td data-label="Status">${statusTag(c.status)}</td>
            <td data-label="Responsible">${c.responsible}</td><td data-label="Deadline">${when(ctx, c.deadline)}</td>
            <td data-label="Gaps">${c.gaps}</td><td data-label="Stalled">${c.stalled ? 'yes' : 'no'}</td></tr>`)}</tbody></table></div>`}
        <div class="card"><h3>Recent activity (metadata)</h3>
          ${recent.length === 0 ? html`<p class="note">No events yet.</p>` : html`<ol class="timeline">${recent.map((e) => html`<li class="${e.result === 'denied' ? 'denied' : ''}"><span class="t">${when(ctx, e.at)}</span>${e.actor} (${e.actorOrg}) · ${e.action}${e.caseId ? html` · ${e.caseId}` : ''} · ${e.result}</li>`)}</ol>`}</div>
      </div>
      <aside>
        <section class="card" aria-labelledby="demo-panel"><h2 id="demo-panel">Demo panel</h2>
          <p>Demo clock: <strong>${ctx.clock?.label}</strong> (version ${ctx.clock?.version})</p>
          <form method="post" action="/tower/clock" class="inline-form">
            <input type="hidden" name="expectedVersion" value="${ctx.clock?.version}">
            <div><label for="hours">Move the clock forward (hours)</label>
            <select id="hours" name="hours"><option value="1">1 hour</option><option value="6">6 hours</option><option value="24" selected>24 hours</option><option value="48">48 hours</option></select></div>
            <button type="submit">Move clock forward</button></form>
          ${extra?.sample ?? ''}
          <form method="post" action="/tower/reset" style="margin-top:1.2rem">
            <p class="note">Reset drops and rebuilds the demo database from the seed. The audit history does not survive a reset.</p>
            <button type="submit" class="danger">Reset the demo to the seed</button></form>
        </section>
        ${extra?.orgs ?? ''}
        <div class="card"><h3>JARVIS health</h3>
          <p class="note">JARVIS: not built yet (m5). Events behind, drafts pending, pause and resume: not built yet (m5).</p></div>
      </aside>
    </div>`, ctx);
}

export function towerAuditPage(ctx: PageCtx, events: any[], deniedCount: number): string {
  return page('Audit metadata', html`<section class="pagehead"><p class="eyebrow">Control tower</p><h1>Audit metadata</h1>
    <p class="lede">Metadata only: actor, action, time and result. No terms, reasons or contents.</p></section>
    <div class="tiles"><div class="tile"><span class="k">Denied requests</span><span class="n">${deniedCount}</span></div>
      <div class="tile"><span class="k">Events shown</span><span class="n">${events.length}</span><span class="s">newest first</span></div></div>
    ${events.length === 0 ? html`<p class="empty">No events</p>` : html`<div class="table-wrap"><table class="data"><caption class="sr-only">Audit metadata</caption>
      <thead><tr><th scope="col">Time</th><th scope="col">Actor</th><th scope="col">Action</th><th scope="col">Case</th><th scope="col">Result</th></tr></thead>
      <tbody>${events.map((e) => html`<tr><td data-label="Time">${e.atLabel}</td><td data-label="Actor">${e.actor} (${e.actorOrg})</td>
        <td data-label="Action">${e.action}</td><td data-label="Case">${e.caseId ?? '—'}</td><td data-label="Result">${e.result}</td></tr>`)}</tbody></table></div>`}
    <p><a href="/tower">Back to the control tower</a></p>`, ctx);
}

export function notFoundPage(ctx: PageCtx): string {
  return page('Not found', html`<section class="pagehead"><p class="eyebrow">404</p><h1>Not found</h1>
    <p class="lede">There is nothing here, or you do not have access.</p><div class="actions"><a class="btn" href="/desk">Go to your desk</a></div></section>`, ctx);
}

export function errorPage(ctx: PageCtx, status: number, message: string): string {
  return page('Not possible', html`<section class="pagehead"><p class="eyebrow">${status}</p><h1>Not possible (${status})</h1>
    <div class="alert" role="alert">${message}</div><div class="actions"><a class="btn" href="/desk">Go to your desk</a></div></section>`, ctx);
}
