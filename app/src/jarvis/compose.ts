// JARVIS (simulated): rule-based sentences from the facts the server sends. No AI model, no arithmetic, no database:
// every figure below arrives as a finished decimal string. This file imports nothing from the app.
export interface Line { text: string; cites: string[] }
export interface Proposal { kind: string; lines: Line[]; drafts?: Array<{ cite: string; body: string }> }
export interface WorkerEvent { seq: number; type: string; context: { kind: string; cites: string[]; facts: any } }

/** "50049.90" → "50,049.90". String work only. */
const group = (s: string) => { const [i, d] = s.split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d !== undefined ? `.${d}` : ''); };
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const gapsWord = (n: number) => `${n} ${n === 1 ? 'gap' : 'gaps'}`;
const money = (field: string, v: string) => (field === 'unit price' || field === 'freight' ? group(v) : v);

function changes(prev: { changes: Array<{ field: string; from: string | null; to: string | null }> }): string {
  return prev.changes.map((c) => c.from === null ? `${c.field} added: ${money(c.field, c.to!)}` : c.to === null ? `${c.field} removed`
    : `${c.field} ${money(c.field, c.from)} → ${money(c.field, c.to)}`).join('; ');
}

function explain(f: any): Proposal {
  const cur: string = f.currency; const all: string[] = f.quotes.map((q: any) => q.cite);
  const by = (letter: string) => f.quotes.find((q: any) => q.letter === letter);
  const lines: Line[] = [{ text: `Same basis (${f.priceBasis}) and currency (${cur}).`, cites: all }];
  if (f.pair) {
    lines.push({ text: f.pair.goodsLower ? `${f.pair.goodsLower}'s goods total is ${group(f.pair.goodsDiff)} ${cur} lower.` : 'The goods totals are equal.', cites: all });
  } else {
    for (const q of f.quotes) lines.push({ text: `${q.letter} r${q.revisionNo}: goods total ${group(q.goodsTotal)} ${cur}.`, cites: [q.cite] });
  }
  for (const q of f.quotes) if (q.gaps.length) lines.push({ text: `${q.letter} left ${list(q.gaps)} blank: ${gapsWord(q.gaps.length)}.`, cites: [q.cite] });
  if (f.pair?.totals) {
    const t = f.pair.totals; const [a, b] = f.quotes;
    const low = t.lower ? by(t.lower) : null; const high = low ? (low === a ? b : a) : null;
    const tax = t.sameTax ? (a.taxStatus === 'excluded' ? ' Both exclude tax.' : ' Both include tax.') : ` Tax status differs: ${a.letter} ${a.taxStatus}, ${b.letter} ${b.taxStatus}.`;
    lines.push({ text: (low ? `Both totals known. ${low.cite} ${group(low.knownTotal)} ${cur} is ${group(t.diff)} lower than ${high.cite} ${group(high.knownTotal)} ${cur}.`
      : `Both totals known and equal: ${group(a.knownTotal)} ${cur}.`) + tax, cites: all });
  } else if (f.pair?.threshold) {
    const th = f.pair.threshold; const k = by(th.known); const o = by(th.other);
    lines.push({ text: `${k.letter}'s known total ${group(k.knownTotal)} ${cur} is goods plus freight. ` + (th.room
      ? `${o.letter}'s total is lower only if its freight is under ${group(th.room)} ${cur}, with insurance and tax status on the same terms.`
      : `${o.letter}'s goods total alone is not lower than that.`), cites: all });
  }
  for (const q of f.quotes) if (q.previous?.changes.length) lines.push({ text: `${q.letter} revised: ${changes(q.previous)}.`, cites: [q.previous.cite] });
  for (const q of f.quotes) if (q.validBeforeDeadline) lines.push({ text: `${q.cite} validity ends ${q.validUntil}, before the quote deadline (${f.quoteDeadline}).`, cites: [q.cite] });
  const drafts = (f.draftable as string[]).map((cite) => { const q = f.quotes.find((x: any) => x.cite === cite);
    return { cite, body: `Please state ${list(q.gaps)} for ${f.rfq}. Your revision ${q.revisionNo} is kept unchanged.` }; });
  return { kind: 'comparison_explanation', lines: lines.slice(0, 12), drafts };
}

function quote(f: any): Proposal[] {
  const own: Line[] = [{ cites: [f.cite], text: f.gaps.length
    ? `Your r${f.revisionNo} leaves ${list(f.gaps)} blank: ${gapsWord(f.gaps.length)}. The buyer sees each blank as a gap, never as zero.`
    : `Your r${f.revisionNo} states freight, insurance and tax status: no gaps.` }];
  if (f.validBeforeDeadline) own.push({ cites: [f.cite], text: `Your r${f.revisionNo} is valid until ${f.validUntil}, before the quote deadline (${f.quoteDeadline}).` });
  const out: Proposal[] = [{ kind: 'completeness_check', lines: own }];
  if (f.previous) {
    out.push({ kind: 'revision_comparison', lines: [{ cites: [f.previous.cite],
      text: `${f.letter} r${f.revisionNo - 1} → r${f.revisionNo}: ${f.previous.changes.length ? changes(f.previous) : 'no stated term changed'}.${f.previous.priceChanged ? '' : ' Unit price unchanged.'}` }] });
  }
  return out;
}

/** What JARVIS proposes for one event. An event it has no rule for gets nothing (and is acknowledged). */
export function compose(ev: WorkerEvent): Proposal[] {
  const f = ev.context.facts;
  switch (ev.context.kind) {
    case 'explain': return [explain(f)];
    case 'quote': return quote(f);
    case 'deadline': return [{ kind: 'deadline_watch', lines: [{ cites: [f.rfq], text: `${f.rfq}: quote deadline ${f.quoteDeadline}; decide by ${f.decideBy}.` }] }];
    default: return [];
  }
}
