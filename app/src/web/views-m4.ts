// m4 screens: the "Open discussion" confirmation (design review 3.4 "Step 5: open discussion (with gate checks)")
// and the room (thread, agenda, private notes, participants). SYNTHETIC DEMO.
// No button here can accept, sign, order, pay or transfer: none exists in the demo.
import { html, Safe } from './html.js';
import type { RoomCan } from '../engine/transitions.js';
import type { CompareColumn, Comparison } from '../reads-m2.js';
import type { RoomView } from '../reads-m4.js';
import type { CaseView } from '../reads.js';
import { page, ribbon, type PageCtx } from './views.js';
import { gapMark, syn } from './views-m2.js';

const GAP_NAME: Record<string, string> = { freight: 'Freight', insurance: 'Insurance', tax: 'Tax status' };
export const BOUNDARY = 'Opening a discussion does not accept a quote, sign, order or move funds. It is not intended to form a contract (legal effect open, pending review).';

/** The confirmation step before `room.open`. Shown to the buyer only. */
export function discussionConfirmPage(ctx: PageCtx, c: CaseView, col: CompareColumn, cmp: Comparison, others: string[], idemKey: string, message?: string): string {
  const a = ctx.actor!; const r = col.revision; const rv = cmp.reviewed;
  const ready = col.canOpen && !!rv?.current;
  const why = !col.canOpen ? col.selectable.replace(/^no · /, '') : !rv ? 'Mark the comparison as reviewed first.' : !rv.current ? 'A quote changed since you reviewed it' : null;
  return page(`Open discussion · ${c.id}`, html`
    <div class="ingot-stage"><section class="ingot" aria-labelledby="od-title"><p class="over">Case ${c.id} · step 5</p>
      <h1 id="od-title">Open discussion with ${col.supplier}?</h1>
      <p class="stamp">As: ${a.orgName} (${a.orgLetter}) · Quote ${col.letter} r${r.revisionNo} · valid to ${r.validUntil}</p></section></div>
    ${ribbon(c, ctx)}
    ${message ? html`<div class="alert" role="alert">${message}</div>` : ''}
    <form method="post" action="/cases/${c.id}/discussion" class="card confirm" aria-labelledby="od-check">
      <h2 id="od-check">Before you open it</h2>
      ${ready ? html`<p class="info" data-testid="od-checked">Snapshot ${rv!.label} · checked just now: current, valid, ${col.gaps.length === 0 ? 'no gaps' : `${col.gaps.length} ${col.gaps.length === 1 ? 'gap' : 'gaps'} to acknowledge`}</p>`
        : html`<p class="alert" data-testid="od-blocked">Not possible now: ${why}</p>`}
      <dl class="facts">
        <dt>Unit price</dt><dd>${syn(r.unitPrice, r.currency)} <span class="note">${r.priceBasis}</span></dd>
        <dt>Goods total</dt><dd>${syn(r.goodsTotal, r.currency)}</dd>
        <dt>Freight</dt><dd>${r.freight === null ? gapMark('freight') : syn(r.freight, r.currency)}</dd>
        <dt>Insurance</dt><dd>${r.insurance === null ? gapMark('insurance') : r.insurance}</dd>
        <dt>Tax status</dt><dd>${r.taxStatus === null ? gapMark('tax') : r.taxStatus}</dd>
        <dt>Known total</dt><dd>${col.knownTotal === null ? html`<span class="cannot">cannot total (${col.gaps.length} ${col.gaps.length === 1 ? 'gap' : 'gaps'})</span>` : html`${syn(col.knownTotal, r.currency)} <span class="note">goods + freight</span>`}</dd></dl>
      <ul class="checks">
        <li>Opens one private room for you and ${col.supplier} only.</li>
        <li>Closes the request to new quotes.${others.length ? html` ${others.join(' and ')} ${others.length === 1 ? 'is' : 'are'} told "not selected", with no winner or price.` : ''}</li>
        <li><strong>Does NOT accept the quote, sign, order or move funds.</strong> Not intended as a contract (legal effect open, pending review).</li>
        <li>No message is sent to anyone: this is a local demo with synthetic data.</li></ul>
      ${ready && col.gaps.length ? html`<fieldset class="ack"><legend>Acknowledge ${col.gaps.length} open ${col.gaps.length === 1 ? 'gap' : 'gaps'} to continue</legend>
        <p class="note">Each gap you tick is carried into the room as an agenda item. It is not counted as zero.</p>
        ${col.gaps.map((g) => html`<label class="tick" for="ack-${g.field}"><input id="ack-${g.field}" type="checkbox" name="ack" value="${g.id}" required>
          ${GAP_NAME[g.field] ?? g.field} is not stated in r${r.revisionNo}. I open the discussion anyway.</label>`)}</fieldset>` : ''}
      <input type="hidden" name="expectedVersion" value="${c.version}"><input type="hidden" name="revisionId" value="${r.id}">
      <input type="hidden" name="snapshotId" value="${rv?.id ?? ''}"><input type="hidden" name="idempotencyKey" value="${idemKey}">
      <div class="actions"><a class="btn ghost" href="/cases/${c.id}">Cancel</a>
        ${ready ? html`<button type="submit" data-testid="od-submit">Open discussion as ${a.orgName} (${a.orgLetter})</button>` : ''}</div>
    </form>`, ctx);
}

/** The room, for an active participant. `keys` are fresh idempotency keys for the forms (a double click posts once). */
export function roomPage(ctx: PageCtx, c: CaseView, room: RoomView, can: RoomCan, keys: string[], message?: string, info?: string): string {
  const a = ctx.actor!;
  const me = room.side === 'buyer' ? room.buyer : room.supplier; const other = room.side === 'buyer' ? room.supplier : room.buyer;
  const s = room.selected; const open = room.status === 'open';
  const key = (i: number) => html`<input type="hidden" name="idempotencyKey" value="${keys[i]}">`;
  return page(`Room · ${c.id}`, html`
    <div class="ingot-stage"><section class="ingot" aria-labelledby="room-title"><p class="over">Room ${c.id} · ${room.rfqNumber}</p>
      <h1 id="room-title">${me} <span aria-hidden="true">↔</span><span class="sr-only"> and </span> ${other}</h1>
      <p class="stamp" data-testid="room-stamp">${open ? 'Discussion open · next: agree terms outside the platform' : `Discussion closed ${room.closedAt} by ${room.closedBy}`}${room.side === 'buyer' ? ` · v${room.version}` : ''}</p></section></div>
    ${ribbon(c, ctx)}
    ${message ? html`<div class="alert" role="alert">${message}</div>` : ''}${info ? html`<div class="info" role="status">${info}</div>` : ''}
    <p class="note boundary" data-testid="room-boundary">A private discussion between two organizations. Nothing here accepts a quote, signs, orders, pays or transfers anything: no such button exists in this demo. Not intended to form a contract (legal effect open, pending review). No message leaves this demo.</p>
    ${!open ? html`<p class="info" data-testid="room-closed">Closed with the reason: "${room.closeReason}". The room is read-only.</p>` : ''}
    <nav class="room-nav" aria-label="Room sections"><a href="#h-thread">Thread</a><a href="#h-agenda">Agenda</a><a href="#h-notes">Private notes</a><a href="#h-selected">Selected quote</a></nav>
    <div class="grid cols-2 room">
      <div>
        <section class="card" aria-labelledby="h-thread"><h2 id="h-thread">Thread</h2>
          ${room.messages.length ? html`<ol class="thread" data-testid="thread">${room.messages.map((m) => html`<li class="${m.mine ? 'mine' : ''}"><p class="who">${m.author} <span class="t">${m.at}</span></p><p class="msg">${m.body}</p></li>`)}</ol>`
            : html`<p class="empty">No messages yet.</p>`}
          ${can.post ? html`<form method="post" action="/cases/${c.id}/room/messages" class="room-form">${key(0)}
            <label for="rm-body">Message as ${me}</label><textarea id="rm-body" name="body" rows="3" required maxlength="2000"></textarea>
            <p><button type="submit">Message as ${me}</button></p></form>` : ''}</section>
        <section class="card" aria-labelledby="h-selected"><h2 id="h-selected">Selected: ${room.side === 'buyer' ? `${room.supplier.replace(/^.*\((.)\)$/, '$1')} r${s.revisionNo}` : `your r${s.revisionNo}`} <span class="chip next">read-only</span></h2>
          <p class="note">${room.snapshot ? `From snapshot ${room.snapshot}. ` : ''}The revision as submitted; it cannot be changed here. Amounts are synthetic (${s.currency}), never market prices.</p>
          <dl class="facts">
            <dt>Unit price</dt><dd>${syn(s.unitPrice, s.currency)} <span class="note">${s.priceBasis}</span></dd>
            <dt>Goods total</dt><dd>${syn(s.goodsTotal, s.currency)}</dd>
            <dt>Freight</dt><dd>${s.freight === null ? gapMark('freight') : syn(s.freight, s.currency)}</dd>
            <dt>Insurance</dt><dd>${s.insurance === null ? gapMark('insurance') : s.insurance}</dd>
            <dt>Tax status</dt><dd>${s.taxStatus === null ? gapMark('tax') : s.taxStatus}</dd>
            <dt>Known total</dt><dd>${s.knownTotal === null ? html`<span class="cannot">cannot total (gaps on the agenda)</span>` : html`${syn(s.knownTotal, s.currency)} <span class="note">goods + freight</span>`}</dd>
            <dt>Valid until</dt><dd>${s.validUntil}</dd></dl></section>
        <section class="card" aria-labelledby="h-people"><h2 id="h-people">Participants</h2>
          <p class="note">People, not organizations: nobody else in either organization can open this room.</p>
          <ul class="people">${room.participants.map((p) => html`<li><span>${p.name}${p.you ? ' (you)' : ''} ${p.status === 'revoked' ? html`<span class="chip never">revoked</span>` : p.status === 'access_ended' ? html`<span class="chip never">access ended by their organization</span>` : ''}</span>
            ${can.revokeParticipant && p.canBeRevoked ? html`<form method="post" action="/cases/${c.id}/room/participants/${p.userId}/revoke" class="inline-form">
              <div><label for="rp-${p.userId}">Reason for revoking ${p.name}</label><input id="rp-${p.userId}" type="text" name="reason" required maxlength="500"></div>
              <button type="submit" class="danger">Revoke participant</button></form>` : ''}</li>`)}</ul></section>
      </div>
      <aside>
        <section class="card" aria-labelledby="h-agenda"><h2 id="h-agenda">Agenda</h2>
          ${room.agenda.length ? html`<ul class="agenda" data-testid="agenda">${room.agenda.map((i) => html`<li class="${i.status}">
            <span class="box" aria-hidden="true">${i.status === 'resolved' ? '☑' : '☐'}</span>
            <span class="what">${i.body}${i.source === 'gap' ? html` <span class="chip gapchip">gap</span>` : ''}
              <span class="note">${i.status === 'resolved' ? `resolved by ${i.resolvedBy}` : `open · added by ${i.addedBy}`}</span></span>
            ${can.resolveAgenda && i.status === 'open' ? html`<form method="post" action="/cases/${c.id}/room/agenda/${i.id}/resolve"><button type="submit" class="ghost small" aria-label="Mark resolved: ${i.body}">Mark resolved</button></form>` : ''}</li>`)}</ul>`
            : html`<p class="empty">Nothing on the agenda yet.</p>`}
          ${can.addAgenda ? html`<form method="post" action="/cases/${c.id}/room/agenda" class="room-form">${key(1)}
            <label for="ag-body">New agenda item</label><input id="ag-body" type="text" name="body" required maxlength="200" placeholder="Assay certificate format">
            <p><button type="submit" class="ghost">Add to the agenda as ${me}</button></p></form>` : ''}</section>
        <section class="card" aria-labelledby="h-notes"><h2 id="h-notes">Private notes <span class="chip next">your organization only</span></h2>
          <p class="note">Only ${me}'s participants read these. ${other} never sees them, and neither does the platform operator.</p>
          ${room.notes.length ? html`<ul class="notes" data-testid="notes">${room.notes.map((n) => html`<li><p class="who">${n.author} <span class="t">${n.at}</span></p><p class="msg">${n.body}</p></li>`)}</ul>` : html`<p class="empty">No notes yet.</p>`}
          ${can.addNote ? html`<form method="post" action="/cases/${c.id}/room/notes" class="room-form">${key(2)}
            <label for="nt-body">Private note</label><textarea id="nt-body" name="body" rows="2" required maxlength="2000"></textarea>
            <p><button type="submit" class="ghost">Save note for ${me}</button></p></form>` : ''}</section>
        ${can.close ? html`<section class="card" aria-labelledby="h-close"><h2 id="h-close">Close the discussion</h2>
          <p class="note">Either side can close it, with a reason the other side reads. Closing is final and records nothing as agreed.</p>
          <form method="post" action="/cases/${c.id}/room/close" class="room-form">
            <label for="cl-reason">Reason</label><input id="cl-reason" type="text" name="reason" required maxlength="500">
            <p><button type="submit" class="danger">Close discussion as ${me}</button></p></form></section>` : ''}
        <p class="note">Later, not built: files, milestones, disputes, holds, a room summary by JARVIS (m5).</p>
      </aside>
    </div>
    <p><a href="/cases/${c.id}">Back to the case</a> · <a href="/desk">Back to the trade desk</a></p>`, ctx);
}
