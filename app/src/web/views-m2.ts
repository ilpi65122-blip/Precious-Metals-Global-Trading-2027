// m2 screens: the request form and the quotes panel on the buyer's case page, the supplier's case page with
// the quote form, and the operator's organization card. SYNTHETIC DEMO: every amount carries "SYN".
// Design review 3.4 (sketches "Step 1" and "Step 2"). No ranking, no "best", no total for a quote with gaps.
import { html, Safe } from './html.js';
import type { CaseCan, QuoteCan } from '../engine/transitions.js';
import { group, type Comparison, type BuyerRequest, type InvitationView, type QuoteView, type RevisionView, type RfqView, type SupplierCase } from '../reads-m2.js';
import type { CaseView } from '../reads.js';
import { ICON, page, ribbon, statusTag, when, type PageCtx } from './views.js';

export type Posted = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
const many = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

const INSURANCE = ['in freight', 'included in price', 'excluded'];
const TAX = ['excluded', 'included'];

export const gapMark = (what: string) => html`<span class="gap-mark">${ICON.gap}<span>GAP · not stated</span><span class="sr-only"> (${what})</span></span>`;
export const syn = (v: string, cur: string) => html`<span class="amt">${group(v)} ${cur}</span>`;

function lotFacts(r: RfqView): Safe {
  return html`<dl class="facts">
    <dt>Lot</dt><dd>${r.metal}</dd>
    <dt>Gross mass</dt><dd>${group(r.grossG)} g</dd>
    <dt>Fineness</dt><dd>${r.fineness} ‰</dd>
    <dt>Fine g</dt><dd><strong>${group(r.fineG)}</strong> <span class="note">(server)</span></dd>
    <dt>Currency · price basis</dt><dd>${r.currency} · ${r.priceBasis}</dd>
    <dt>Region</dt><dd>${r.region}</dd>
    <dt>Delivery window</dt><dd>${r.deliveryFrom} to ${r.deliveryTo}</dd>
    <dt>Quote deadline</dt><dd>${r.quoteDeadline}${r.status === 'open' ? html` <span class="note">(${r.hoursLeft ?? 'passed'})</span>` : ''}</dd>
    <dt>Decide by</dt><dd>${r.decideBy}</dd></dl>`;
}

// ---------- Buyer: the request form (Draft) ----------
function requestForm(ctx: PageCtx, c: CaseView, req: BuyerRequest, posted?: Posted): Safe {
  const a = ctx.actor!; const r = req.rfq;
  const v = (name: string, saved: string | undefined) => (posted ? one(posted[name]) : saved ?? '');
  const ticks = posted ? many(posted.invitees) : req.draftInvitees;
  const approved = req.suppliers.filter((s) => s.status === 'approved');
  return html`<form method="post" action="/cases/${c.id}/rfq" class="card request-form" aria-labelledby="h-request">
    <h2 id="h-request">Request for quotation${r ? html` <span class="chip next">${r.number} · draft</span>` : ''}</h2>
    <p class="note">Describe the lot, set the delivery window and deadlines, and tick the suppliers to invite. Times are demo days and hours, such as "D2 17:00".</p>
    <input type="hidden" name="expectedVersion" value="${c.version}">
    <div class="groups3">
      <fieldset><legend>Lot</legend>
        <label for="f-metal">Metal and form</label><input id="f-metal" type="text" name="metal" required maxlength="80" placeholder="Gold bars" value="${v('metal', r?.metal)}">
        <label for="f-gross">Gross mass (g)</label><input id="f-gross" type="text" inputmode="decimal" name="grossG" required placeholder="1000.000" value="${v('grossG', r?.grossG)}">
        <label for="f-fine">Fineness (‰)</label><input id="f-fine" type="text" inputmode="decimal" name="fineness" required placeholder="999.0" value="${v('fineness', r?.fineness)}">
        <p class="server-line" data-testid="fine-g">Fine g <strong>${r ? group(r.fineG) : '…'}</strong> <span class="note">(server${r ? '' : ': computed when you save'})</span></p>
        <p class="note">Currency SYN (synthetic) · priced per fine gram.</p>
        <input type="hidden" name="currency" value="SYN"><input type="hidden" name="priceBasis" value="per fine gram">
      </fieldset>
      <fieldset><legend>Delivery</legend>
        <label for="f-region">Region</label><input id="f-region" type="text" name="region" required maxlength="80" placeholder="Region North" value="${v('region', r?.region)}">
        <label for="f-from">Delivery window from</label><input id="f-from" type="text" name="deliveryFrom" required placeholder="D5" value="${v('deliveryFrom', r?.deliveryFrom)}">
        <label for="f-to">Delivery window to</label><input id="f-to" type="text" name="deliveryTo" required placeholder="D9" value="${v('deliveryTo', r?.deliveryTo)}">
        <label for="f-deadline">Quote deadline</label><input id="f-deadline" type="text" name="quoteDeadline" required placeholder="D2 17:00" value="${v('quoteDeadline', r?.quoteDeadline)}">
        <label for="f-decide">Decide by</label><input id="f-decide" type="text" name="decideBy" required placeholder="D4 17:00" value="${v('decideBy', r?.decideBy)}">
      </fieldset>
      <fieldset><legend>Invitations</legend>
        <p class="note">Approved organizations only.</p>
        ${approved.map((s) => html`<label class="tick"><input type="checkbox" name="invitees" value="${s.id}" data-invite ${ticks.includes(s.id) ? new Safe('checked') : ''}>
          <span>${s.name} (${s.letter})</span></label>`)}
        ${req.suppliers.filter((s) => s.status !== 'approved').map((s) => html`<p class="note">${s.name} (${s.letter}): not active, cannot be invited.</p>`)}
        <p class="note">Suppliers never see this list or each other.</p>
      </fieldset>
    </div>
    <div class="actions">
      <button type="submit" name="do" value="save" class="ghost">Save draft</button>
      <button type="submit" name="do" value="publish">Publish to <span data-invite-count>${ticks.length}</span> suppliers as ${a.orgName} (${a.orgLetter})</button>
    </div>
    <p class="note">Publishing is final for this build: a published request cannot be edited (replacing a request, "supersede", is not built yet). No message is sent to anyone: a supplier sees the invitation on its own desk.</p>
  </form>
  <section class="card preview" aria-labelledby="h-preview"><h2 id="h-preview">Preview as supplier</h2>
    <p class="note">Lot, delivery, deadlines. Never the invite list.</p>
    ${r ? lotFacts(r) : html`<p class="note">Save the draft to see what an invited supplier will see.</p>`}</section>`;
}

// ---------- Buyer: one supplier's block ----------
function revisionFacts(r: RevisionView, withTotal: boolean): Safe {
  return html`<dl class="facts">
    <dt>Unit price</dt><dd>${syn(r.unitPrice, r.currency)} ${r.priceBasis}</dd>
    <dt>Goods total</dt><dd>${syn(r.goodsTotal, r.currency)} <span class="note">(server)</span></dd>
    <dt>Freight</dt><dd>${r.freight === null ? gapMark('freight') : syn(r.freight, r.currency)}</dd>
    <dt>Insurance</dt><dd>${r.insurance === null ? gapMark('insurance') : r.insurance}</dd>
    <dt>Tax status</dt><dd>${r.taxStatus === null ? gapMark('tax') : r.taxStatus}</dd>
    <dt>Valid until</dt><dd>${r.validUntil}</dd>
    ${withTotal ? html`<dt>Goods + freight</dt><dd>${r.goodsPlusFreight === null ? html`<span class="note">No total: this quote has gaps.</span>` : html`${syn(r.goodsPlusFreight, r.currency)} <span class="note">(insurance ${r.insurance}, tax ${r.taxStatus})</span>`}</dd>` : ''}
  </dl>`;
}

function history(q: QuoteView): Safe {
  return html`<p class="note hist-cap">Revision history · amounts in ${q.revisions[0]?.currency ?? 'SYN'} (synthetic)</p><ol class="hist" aria-label="Revision history">${q.revisions.map((r) => html`<li>
    <strong>r${r.revisionNo}</strong> ${r.submittedAt} (${r.unitPrice}, freight ${r.freight ?? 'not stated'}) → ${r.state === 'current' ? (q.status === 'under_review' ? 'current' : q.label) : r.correction ? 'returned for correction' : 'superseded'}</li>`)}</ol>`;
}

function supplierBlock(c: CaseView, can: CaseCan, i: InvitationView): Safe {
  const q = i.quote; const cur = q?.revisions.find((r) => r.state === 'current');
  const dead = i.status === 'revoked' || (q && q.status !== 'under_review' && q.status !== 'correction_requested') || i.orgStatus !== 'approved';
  return html`<article class="quote-block ${dead ? 'ended' : ''}" aria-labelledby="qb-${i.id}" data-testid="quote-block-${i.letter}">
    <header><h3 id="qb-${i.id}"><span class="crest ${i.letter}" aria-hidden="true">${i.letter}</span> ${i.supplier}</h3>
      <span class="chip ${dead ? 'never' : q ? 'built' : 'next'}">${i.label}</span></header>
    ${q && cur ? html`<p class="note">Revision ${cur.revisionNo} of ${q.revisions.length}, submitted ${cur.submittedAt} by ${cur.submittedBy}${q.openGaps.length && !dead ? html` · <strong>${q.openGaps.length} gaps: ${q.openGaps.join(', ')}</strong>` : ''}</p>
      ${cur.correction ? html`<p class="note">Returned for correction ${cur.correction.requestedAt}. Your reason: "${cur.correction.reason}"</p>` : ''}
      ${revisionFacts(cur, true)}${history(q)}` : html`<p class="note">Invited ${i.invitedAt}. No quote yet.</p>`}
    ${i.status === 'revoked' ? html`<p class="note">Invitation revoked. Reason: ${i.revokeReason ?? '—'}. Their revisions stay in your history.</p>` : ''}
    ${can.revokeInvitation && (i.status === 'active' || i.status === 'quoted') ? html`
      <form method="post" action="/cases/${c.id}/invitations/${i.id}/revoke" class="inline-form">
        <input type="hidden" name="expectedVersion" value="${c.version}">
        <div><label for="rv-${i.id}">Reason for revoking ${i.supplier}</label><input id="rv-${i.id}" type="text" name="reason" required maxlength="500"></div>
        <button type="submit" class="danger">Revoke invitation</button></form>` : ''}
  </article>`;
}

// ---------- Buyer: the comparison (m3; design review 3.4 "Step 3: compare, with the gap") ----------
function comparisonSection(ctx: PageCtx, c: CaseView, can: CaseCan, cmp: Comparison): Safe {
  const a = ctx.actor!;
  if (cmp.columns.length === 0) return html`<section class="compare" aria-labelledby="h-compare"><h2 id="h-compare">Comparison</h2><p class="empty">No quotes to compare yet.</p></section>`;
  const rv = cmp.reviewed;
  const row = (k: string, v: unknown) => html`<div class="cmp-row"><dt>${k}</dt><dd>${v}</dd></div>`;
  return html`<section class="compare" aria-labelledby="h-compare"><h2 id="h-compare">Comparison</h2>
    <p class="note">Side by side, as received. No ranking and no "best". A blank is a gap, never zero, and a quote with gaps has no total. All amounts are synthetic (SYN), never market prices.</p>
    ${cmp.discussion ? html`<p class="info" role="status" data-testid="reviewed">Discussion ${cmp.discussion.status === 'open' ? 'open' : 'closed'} with ${cmp.discussion.supplier}, opened on snapshot ${cmp.discussion.snapshot}. This comparison is read-only. <a href="/cases/${c.id}/room">Go to the room</a></p>`
      : rv ? (rv.current ? html`<p class="info" role="status" data-testid="reviewed">Reviewed as ${rv.label} at ${rv.at} · current</p>`
      : html`<p class="alert" role="status" data-testid="reviewed">A quote changed since you reviewed it. ${rv.label} (${rv.at}) is out of date.</p>`)
      : html`<p class="note" data-testid="reviewed">Not reviewed yet.</p>`}
    <div class="cmp-grid" style="--cols:${cmp.columns.length}">${cmp.columns.map((col) => { const r = col.revision; return html`
      <article class="cmp-col ${col.blocked ? 'blocked' : ''}" aria-labelledby="cmp-${col.letter}" data-testid="compare-${col.letter}">
        <h3 id="cmp-${col.letter}"><span class="crest ${col.letter}" aria-hidden="true">${col.letter}</span> ${col.supplier} <span class="chip next">r${r.revisionNo}</span></h3>
        <dl>
          ${row('Price basis', r.priceBasis)}
          ${row('Unit price', syn(r.unitPrice, r.currency))}
          ${row('Goods total', syn(r.goodsTotal, r.currency))}
          ${row('Freight', r.freight === null ? gapMark('freight') : syn(r.freight, r.currency))}
          ${row('Insurance', r.insurance === null ? gapMark('insurance') : r.insurance)}
          ${row('Tax status', r.taxStatus === null ? gapMark('tax') : r.taxStatus)}
          ${row('Known total', col.knownTotal === null ? html`<span class="cannot">cannot total (${col.openGaps.length || r.gaps.length} ${(col.openGaps.length || r.gaps.length) === 1 ? 'gap' : 'gaps'})</span>` : html`${syn(col.knownTotal, r.currency)} <span class="note">goods + freight</span>`)}
          ${row('Valid until', html`${r.validUntil}${col.validLeft ? html` <span class="note">(${col.validLeft})</span>` : ''}`)}
          ${row('Selectable', html`<span class="${col.blocked ? 'cannot' : ''}">${col.selectable}</span>`)}
          ${row('History', col.history.length ? col.history.join(' · ') : `r${r.revisionNo} current`)}
        </dl>
        ${can.requestCorrection && col.canReturn ? html`<form method="post" action="/cases/${c.id}/corrections" class="cmp-form">
          <input type="hidden" name="expectedVersion" value="${c.version}"><input type="hidden" name="revisionId" value="${r.id}">
          <label for="corr-${col.letter}">Reason for ${col.supplier}</label>
          <input id="corr-${col.letter}" type="text" name="reason" required maxlength="500" placeholder="Please state freight, insurance and tax status.">
          <button type="submit" class="ghost">Request missing information from ${col.supplier}</button></form>` : ''}
        ${can.openDiscussion && col.canOpen ? (rv?.current
          ? html`<p class="cmp-open"><a class="btn" data-testid="open-${col.letter}" href="/cases/${c.id}/discussion/new?revision=${r.id}">Open discussion with ${col.supplier} …</a></p>`
          : html`<p class="note cmp-open" data-testid="open-${col.letter}-blocked">To open a discussion with ${col.supplier}, mark this comparison as reviewed first.</p>`) : ''}
      </article>`; })}</div>
    <div class="cmp-actions">
      ${can.snapshot ? html`<form method="post" action="/cases/${c.id}/comparison/review"><input type="hidden" name="expectedVersion" value="${c.version}">
        <button type="submit" ${rv?.current ? new Safe('class="ghost"') : ''}>Mark this comparison as reviewed as ${a.orgName} (${a.orgLetter})</button></form>` : ''}
      <p class="note">"Selectable" says what would block opening a discussion. Opening a discussion does not accept a quote, place an order or move funds. It is not intended to form a contract (legal effect open, pending review). "Ask JARVIS to explain" is in the JARVIS panel below.</p>
    </div></section>`;
}

// ---------- Buyer: the published request ----------
function publishedRequest(ctx: PageCtx, c: CaseView, can: CaseCan, req: BuyerRequest): Safe {
  const a = ctx.actor!; const r = req.rfq!;
  const invited = new Set(req.invitations.map((i) => i.supplierOrgId));
  const more = req.suppliers.filter((s) => s.status === 'approved' && !invited.has(s.id));
  return html`<div class="grid cols-2 request-read">
    <section class="card" aria-labelledby="h-request"><h2 id="h-request">Request ${r.number} <span class="chip ${r.status === 'open' ? 'built' : 'never'}">${r.status === 'closed_selected' ? 'closed · one quote selected for discussion' : r.status}</span></h2>
      <p class="note">Published ${r.publishedAt}. Read-only: a published request cannot be edited in this build (replacing it, "supersede", is not built yet).</p>
      ${lotFacts(r)}</section>
    <section class="card" aria-labelledby="h-inv"><h2 id="h-inv">Invitations</h2>
      <p class="note">Only you see this list. Each supplier sees only its own invitation. No message was sent: each supplier sees the invitation on its own desk.</p>
      <ul class="invites">${req.invitations.map((i) => html`<li><span class="crest ${i.letter}" aria-hidden="true">${i.letter}</span> ${i.supplier} <span class="chip ${i.status === 'revoked' ? 'never' : 'next'}">${i.status}</span></li>`)}</ul>
      ${can.invite && r.beforeDeadline && more.length ? html`<form method="post" action="/cases/${c.id}/invitations" class="inline-form">
        <input type="hidden" name="expectedVersion" value="${c.version}">
        <div><label for="add-inv">Invite one more approved supplier</label>
          <select id="add-inv" name="supplierOrgId">${more.map((s) => html`<option value="${s.id}">${s.name} (${s.letter})</option>`)}</select></div>
        <button type="submit" class="ghost">Invite as ${a.orgName} (${a.orgLetter})</button></form>`
        : r.status === 'open' && !r.beforeDeadline ? html`<p class="note">Quote deadline passed: no further invitations.</p>` : ''}
      ${can.cancelRfq ? html`<form method="post" action="/cases/${c.id}/rfq/cancel" class="inline-form" style="margin-top:1rem">
        <input type="hidden" name="expectedVersion" value="${c.version}">
        <div><label for="cancel-rfq">Cancel this request (reason, optional)</label><input id="cancel-rfq" type="text" name="reason" maxlength="500"></div>
        <button type="submit" class="danger">Cancel request as ${a.orgName} (${a.orgLetter})</button></form>` : ''}
    </section></div>
  ${comparisonSection(ctx, c, can, req.comparison)}
  <section aria-labelledby="h-quotes" class="quotes-panel"><h2 id="h-quotes">Quotes and history</h2>
    <p class="note">One block per invited supplier, as received, with every revision. No ranking and no "best". All amounts are synthetic (SYN), never market prices.</p>
    <div class="quote-grid">${req.invitations.map((i) => supplierBlock(c, can, i))}</div></section>`;
}

/** The request part of the buyer's case page. */
export function requestSection(ctx: PageCtx, c: CaseView, can: CaseCan, req: BuyerRequest, posted?: Posted, info?: string): Safe {
  const note = info ? html`<div class="info" role="status">${info}</div>` : '';
  if (can.saveRfq) return html`${note}${requestForm(ctx, c, req, posted)}`;
  if (req.rfq && req.rfq.status !== 'draft') return html`${note}${publishedRequest(ctx, c, can, req)}`;
  return html`<p class="info">No request was published on this case.</p>`;
}

// ---------- Supplier: the case page ----------
export function supplierCasePage(ctx: PageCtx, s: SupplierCase, can: QuoteCan, timeline: any[], message?: string, info?: string, posted?: Posted, jarvis?: Safe): string {
  const a = ctx.actor!; const r = s.rfq; const q = s.quote; const c = s.c;
  const cur = q?.revisions.find((x) => x.state === 'current');
  const nextNo = (q?.currentRevisionNo ?? 0) + 1;
  const v = (name: string, saved: string | null | undefined) => (posted ? one(posted[name]) : saved ?? '');
  const hint = (id: string) => html`<p class="gap-hint" id="${id}">${ICON.gap} Left blank, this will show as a GAP to the buyer.</p>`;
  const form = can.submit || can.revise ? html`
    <form method="post" action="/cases/${c.id}/quote" class="card quote-form" aria-labelledby="h-quote">
      <h2 id="h-quote">${can.revise ? `Revise your quote (revision ${nextNo})` : 'Your quote'}</h2>
      ${cur?.correction && q?.status === 'correction_requested' ? html`<div class="info" data-testid="correction-reason"><strong>Buyer's reason:</strong> "${cur.correction.reason}"<br>
        Your r${cur.revisionNo} is kept as submitted (returned, not selectable). The fields below are copied from it; change what is needed.</div>` : ''}
      <p class="note">Private: only ${s.buyer} reads it. Amounts are synthetic (${r.currency}), never market prices. Times are demo days and hours, such as "D3 17:00".</p>
      <input type="hidden" name="expectedVersion" value="${s.invitation.version}"><input type="hidden" name="do" value="${can.revise ? 'revise' : 'submit'}">
      <input type="hidden" name="currency" value="${r.currency}">
      <label for="q-basis">Price basis</label>
      <select id="q-basis" name="priceBasis">${['per fine gram', 'per gross gram'].map((b) => html`<option value="${b}" ${(v('priceBasis', cur?.priceBasis ?? r.priceBasis)) === b ? new Safe('selected') : ''}>${b}${b === r.priceBasis ? ' (the request’s)' : ''}</option>`)}</select>
      <label for="q-price">Unit price (${r.currency} ${r.priceBasis})</label>
      <input id="q-price" type="text" inputmode="decimal" name="unitPrice" required placeholder="0.00" value="${v('unitPrice', cur?.unitPrice)}">
      <p class="server-line">Goods total <strong>${cur ? html`${group(cur.goodsTotal)} ${cur.currency}` : '…'}</strong> <span class="note">(server${cur ? `, revision ${cur.revisionNo}` : `: unit price × ${group(r.fineG)} fine g, computed when you submit`})</span></p>
      <label for="q-freight">Freight (${r.currency})</label>
      <input id="q-freight" type="text" inputmode="decimal" name="freight" placeholder="blank = not stated" aria-describedby="h-freight" value="${v('freight', cur?.freight)}">${hint('h-freight')}
      <label for="q-ins">Insurance</label>
      <select id="q-ins" name="insurance" aria-describedby="h-ins"><option value="">not stated</option>${INSURANCE.map((o) => html`<option value="${o}" ${v('insurance', cur?.insurance) === o ? new Safe('selected') : ''}>${o}</option>`)}</select>${hint('h-ins')}
      <label for="q-tax">Tax status</label>
      <select id="q-tax" name="taxStatus" aria-describedby="h-tax"><option value="">not stated</option>${TAX.map((o) => html`<option value="${o}" ${v('taxStatus', cur?.taxStatus) === o ? new Safe('selected') : ''}>${o}</option>`)}</select>${hint('h-tax')}
      <label for="q-valid">Valid until</label>
      <input id="q-valid" type="text" name="validUntil" required placeholder="D3 17:00" value="${v('validUntil', cur?.validUntil)}">
      <div class="actions"><button type="submit">Submit revision ${nextNo} as ${a.orgName} (${a.orgLetter})</button></div>
    </form>` : '';
  const why = !q && !can.submit ? (a.orgStatus !== 'approved' ? 'Supplier organization not active' : r.status !== 'open' ? `The request is ${r.status === 'closed_selected' ? 'closed' : r.status}.` : 'Quote deadline passed')
    : q && !can.revise ? (a.orgStatus !== 'approved' ? 'Supplier organization not active' : q.status === 'expired' ? `${q.label}. An expired quote is final.` : q.status === 'withdrawn' ? 'You withdrew this quote. That is final.'
      : q.status === 'not_selected' ? 'Closed by the buyer · Not selected. You are not told who was selected, or at what price.'
      : q.status === 'selected' ? null
      : r.status !== 'open' ? `The request is ${r.status === 'closed_selected' ? 'closed' : r.status}.` : q.status === 'correction_requested' ? 'Decide-by passed' : 'Quote deadline passed: no free revision.') : null;
  const roomCard = q?.status === 'selected' ? html`<section class="card" aria-labelledby="h-room-link"><h2 id="h-room-link">Discussion</h2>
    ${s.room ? html`<p>The buyer opened a private discussion with you on your revision ${q.currentRevisionNo}. It does not accept your quote, place an order or move funds.</p>
      <p><a class="btn" href="/cases/${c.id}/room" data-testid="room-link">Go to the room${s.room === 'closed' ? ' (closed, read-only)' : ''}</a></p>`
      : html`<p class="note" data-testid="room-hidden">Your organization's quote was selected for a discussion. You are not a participant in the room.</p>`}</section>` : '';
  return page(c.id, html`
    <div class="ingot-stage"><section class="ingot" aria-labelledby="case-title"><p class="over">Invitation · from ${s.buyer}</p>
      <h1 id="case-title">${c.id}</h1><p class="stamp">${r.metal} · ${group(r.fineG)} fine g · ${r.region} · ${r.currency}</p></section></div>
    ${ribbon(c, ctx)}
    ${message ? html`<div class="alert" role="alert">${message}</div>` : ''}${info ? html`<div class="info" role="status">${info}</div>` : ''}
    <div class="grid cols-2">
      <div>
        <section class="card" aria-labelledby="h-req"><h2 id="h-req">The request ${r.number}</h2>
          <p class="note">From ${s.buyer}. You see the lot, delivery and deadlines. You never see who else is invited.</p>${lotFacts(r)}</section>
        ${roomCard}
        ${form}
        ${why ? html`<p class="info" data-testid="quote-closed">${why}</p>` : ''}
        ${can.withdraw ? html`<form method="post" action="/cases/${c.id}/quote/withdraw" class="card">
          <h2>Withdraw your quote</h2><p class="note">A withdrawn quote is final. The buyer keeps your revisions in the history.</p>
          <input type="hidden" name="expectedVersion" value="${s.invitation.version}">
          <label for="wd-reason">Reason (optional)</label><input id="wd-reason" type="text" name="reason" maxlength="500">
          <p style="margin:.9rem 0 0"><button type="submit" class="danger">Withdraw quote as ${a.orgName} (${a.orgLetter})</button></p></form>` : ''}
        ${jarvis ?? ''}
      </div>
      <aside>
        <section class="card" aria-labelledby="h-own"><h2 id="h-own">Your quote</h2>
          ${q && cur ? html`<p>${statusTag(c.status)} <span class="note">revision ${cur.revisionNo}${q.status !== 'under_review' ? ` · ${q.label}` : ''}</span></p>
            ${q.openGaps.length && (q.status === 'under_review' || q.status === 'correction_requested') ? html`<p class="gap-hint">${ICON.gap} ${q.openGaps.length} gaps: ${q.openGaps.join(', ')}. Each blank shows as a gap to the buyer.</p>` : ''}
            ${revisionFacts(cur, false)}<h3>History</h3>${history(q)}` : html`<p class="note">No quote yet.</p>`}</section>
        <section class="card" aria-labelledby="h-timeline"><h2 id="h-timeline">Timeline</h2>
          <p class="note">Your organization's actions on this case, from the audit trail.</p>
          <ol class="timeline">${timeline.map((e) => html`<li class="${e.result === 'denied' ? 'denied' : ''}"><span class="t">${when(ctx, e.at)}</span>${e.actor} (${e.actorOrg}) · ${e.action}${e.result === 'ok' ? '' : html` · refused (${e.statusCode})`}</li>`)}</ol></section>
      </aside>
    </div>
    <p><a href="/desk">Back to the trade desk</a></p>`, ctx);
}

// ---------- Operator: demo panel additions ----------
export function sampleForm(ctx: PageCtx, fresh: boolean): Safe {
  return html`<form method="post" action="/tower/sample" style="margin-top:1.2rem">
    <p class="note">Sample story: Ana opens a case and publishes the request, Ben quotes twice, Cara quotes with three blanks. Played as normal actions of the synthetic people; the clock moves to D1 11:30.</p>
    ${fresh ? html`<button type="submit">Load the sample story</button>` : html`<button type="submit" disabled aria-disabled="true">Load the sample story</button> <span class="note" data-testid="sample-blocked">Reset the demo first</span>`}</form>`;
}

export function orgsCard(orgs: Array<{ id: string; letter: string; name: string; status: string }>): Safe {
  return html`<section class="card" aria-labelledby="h-orgs"><h2 id="h-orgs">Organizations</h2>
    <p class="note">Status only. A suspended organization cannot be invited and cannot quote ("Supplier organization not active").</p>
    <ul class="orgs">${orgs.map((o) => html`<li><p><span class="crest ${o.letter}" aria-hidden="true">${o.letter}</span> ${o.name} (${o.letter}) ${statusTag(o.status)}</p>
      <form method="post" action="/tower/orgs/${o.id}/status" class="inline-form">
        <input type="hidden" name="do" value="${o.status === 'approved' ? 'suspend' : 'reinstate'}">
        <div><label for="org-${o.letter}">Reason to ${o.status === 'approved' ? 'suspend' : 'reinstate'} ${o.name}</label><input id="org-${o.letter}" type="text" name="reason" required maxlength="500"></div>
        <button type="submit" class="${o.status === 'approved' ? 'danger' : 'ghost'}">${o.status === 'approved' ? 'Suspend' : 'Reinstate'}</button></form></li>`)}</ul></section>`;
}
