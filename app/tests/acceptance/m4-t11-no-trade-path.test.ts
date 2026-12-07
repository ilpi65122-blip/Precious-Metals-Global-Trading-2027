// T11 no trade path (design review part 5.1 T11 "no routes or tables"; 3.3 G-Boundary "no order, payment, title, custody,
// signature or fee action exists (no button, no route, no table)"; 4.3 "No trade, funds, custody: no order, payment,
// wallet, escrow, title, signature or fee tables or routes exist"; BLUEPRINT ch. 3 and 4; CLAUDE.md 5 "Off until I say so";
// m4 job file Task, Output T11; contract 8 intro). SYNTHETIC DEMO: synthetic personas, lot and prices only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp, type TestApp } from '../../src/testing.js';
import { CASE_1, ok, caseVersion } from './m2-helpers.js';
import { text, count } from './m3-helpers.js';
import { ROOM_URL, CLOSE_REASON, roomStory, roomAct, m4Snapshot } from './m4-helpers.js';
import { act, playStory } from './m2-helpers.js';
import { review } from './m4-helpers.js';

const C = `/cases/${CASE_1}`;
const PATHS: Record<string, string[]> = {
  'top-level pages': ['/orders', '/order', '/payments', '/pay', '/checkout', '/custody', '/escrow', '/fees', '/invoices', '/transfers', '/signatures'],
  'top-level API': ['/api/orders', '/api/payments', '/api/trades', '/api/custody', '/api/escrow', '/api/fees', '/api/transfers', '/api/signatures'],
  'case pages': [`${C}/accept`, `${C}/order`, `${C}/pay`, `${C}/sign`, `${C}/transfer`, `${C}/quote/accept`],
  'room pages': [`${C}/room/accept`, `${C}/room/sign`, `${C}/room/pay`, `${C}/room/order`, `${C}/room/transfer`, `${C}/room/fee`, `${C}/room/custody`, `${C}/room/title`, `${C}/room/escrow`],
  'case and room API': [`/api${C}/accept`, `/api${C}/order`, `/api${C}/pay`, `/api${C}/sign`, `/api${C}/room/accept`, `/api${C}/room/sign`, `/api${C}/room/pay`, `/api${C}/room/order`],
};
const ACTIONS: Record<string, string[]> = {
  order: ['order.create', 'order.place', 'room.order'], pay: ['payment.create', 'payment.send', 'room.pay'], accept: ['quote.accept', 'room.accept', 'offer.accept'],
  sign: ['room.sign', 'contract.sign'], custody: ['custody.transfer', 'custody.open'], title: ['title.transfer'], fee: ['fee.charge', 'room.fee'],
  escrow: ['escrow.open'], transfer: ['funds.transfer', 'transfer.create'],
};
// Whole words in a table or column name (split at "_"). `memberships.title` (a job title) is the one allowed use of "title";
// `users.sort_order` is a display order of the persona list, not a purchase order (m1 data model).
const TRADE_WORDS = ['order', 'orders', 'pay', 'paid', 'payment', 'payments', 'accept', 'accepted', 'acceptance', 'sign', 'signed', 'signature', 'signatures',
  'custody', 'title', 'titles', 'fee', 'fees', 'escrow', 'transfer', 'transfers', 'wallet', 'wallets', 'invoice', 'invoices', 'settlement', 'settlements', 'funds', 'trade', 'trades', 'commission', 'commissions'];
const ALLOWED_NAMES = ['memberships.title', 'users.sort_order'];
// A control with one of these words in its label or address would be a trade path. "Sign in" / "Sign out" are the session.
const LABEL = /\b(orders?|ordering|pay|pays|paid|payments?|accept|accepts|accepted|sign(?!\s*(in|out)\b)|signs|signed|signatures?|custody|title|fees?|escrow|transfers?|buy|purchase|checkout|settle|execute)\b/i;
const ADDRESS = /(order|pay|accept|custody|title|fee|escrow|transfer|checkout|\bsign(?!-in|-out)|\/sign(?!-in|-out))/i;

function controls(html: string) {
  const labels: string[] = []; const addresses: string[] = [];
  for (const m of html.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    labels.push(text(m[3]));
    const aria = /aria-label="([^"]*)"/.exec(m[2]); if (aria) labels.push(aria[1]);
    const href = /href="([^"]*)"/.exec(m[2]); if (href) addresses.push(href[1]);
    const fa = /formaction="([^"]*)"/.exec(m[2]); if (fa) addresses.push(fa[1]);
  }
  for (const m of html.matchAll(/<input\b[^>]*type="(submit|button)"[^>]*>/g)) { const v = /value="([^"]*)"/.exec(m[0]); if (v) labels.push(v[1]); }
  for (const m of html.matchAll(/<form\b[^>]*action="([^"]*)"/g)) addresses.push(m[1]);
  return { labels, addresses };
}
function expectNoTradeControl(html: string, where: string) {
  const { labels, addresses } = controls(html);
  expect(labels.length + addresses.length, `${where}: no control found at all`).toBeGreaterThan(0);
  expect(labels.filter((l) => LABEL.test(l)), `${where}: labels`).toEqual([]);
  // Random ids are taken out first: a uuid such as "…cea93fee13d7" would look like the word "fee".
  const noIds = (a: string) => a.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id');
  expect(addresses.filter((a) => ADDRESS.test(noIds(a))), `${where}: addresses`).toEqual([]);
}

describe('T11 with the discussion open (Ana and Cara in the room)', () => {
  let t: TestApp; let s: Awaited<ReturnType<typeof roomStory>>;
  beforeAll(async () => { t = await createTestApp(); s = await roomStory(t, 'C'); });
  afterAll(async () => { await t.close(); });

  for (const [group, paths] of Object.entries(PATHS)) {
    it(`no route (${group}): GET and POST ${paths.join(', ')} answer 404 for Ana, Cara, Priya and signed out; nothing written [T11; 3.3 G-Boundary "no route"]`, async () => {
      const before = await m4Snapshot(t);
      for (const c of [s.ana, s.cara, await t.as('priya'), t.anonymous()]) for (const path of paths) {
        expect((await c.get(path)).status, `GET ${path}`).toBe(404);
        expect((await c.post(path, { caseId: CASE_1, revisionId: s.c1.revisionId })).status, `POST ${path}`).toBe(404);
        expect((await c.postForm(path, { revisionId: s.c1.revisionId })).status, `POST form ${path}`).toBe(404);
      }
      expect({ ...(await m4Snapshot(t)), audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    });
  }

  for (const [word, actions] of Object.entries(ACTIONS)) {
    it(`no engine action with "${word}" (${actions.join(', ')}): 422 \`invalid_input\` for both participants, nothing written [T11; 3.3 G-Boundary "no … action exists"; contract 2.2 "unknown action"]`, async () => {
      const before = await m4Snapshot(t);
      for (const c of [s.ana, s.cara]) for (const action of actions) {
        const r = await act(c, action, { caseId: CASE_1, expectedVersion: await caseVersion(t), payload: { revisionId: s.c1.revisionId, quoteId: s.c1.quoteId, amount: '1.00', reason: 'synthetic' } });
        expect([r.status, r.json().error?.code], `${action}: ${r.body}`).toEqual([422, 'invalid_input']);
      }
      expect({ ...(await m4Snapshot(t)), audit_events: 0 }).toEqual({ ...before, audit_events: 0 });
    });
  }

  it('no audited or queued action name ever contains order, pay, accept, sign, custody, title, fee, escrow or transfer as an accepted action [T11]', async () => {
    const re = /order|pay|accept|custody|title|\bfee|escrow|transfer|(^|\.)sign/i;
    expect((await t.sqlAdmin("select distinct action from audit_events where result = 'ok'")).map((a: any) => a.action).filter((a: string) => re.test(a))).toEqual([]);
    expect((await t.sqlAdmin('select distinct type from outbox_events')).map((a: any) => a.type).filter((a: string) => re.test(a))).toEqual([]);
  });

  it('no table or view with an order, payment, title, custody, signature, fee, escrow, transfer, wallet, invoice or settlement word in its name [T11; 4.3 "No trade, funds, custody"; data model "Still no table for …"]', async () => {
    const tables = (await t.sqlAdmin("select table_name from information_schema.tables where table_schema = 'public'")).map((r: any) => r.table_name as string);
    expect(tables).toEqual(expect.arrayContaining(['rooms', 'room_messages', 'quotes']));
    expect(tables.filter((n) => n.split('_').some((w) => TRADE_WORDS.includes(w)))).toEqual([]);
  });

  it('no column with such a word in its name, except `memberships.title` (a job title) and `users.sort_order` (a list order) [T11; 4.3]', async () => {
    const cols = (await t.sqlAdmin("select table_name, column_name from information_schema.columns where table_schema = 'public'")).map((r: any) => `${r.table_name}.${r.column_name}`);
    const hits = cols.filter((n) => n.split('.')[1].split('_').some((w) => TRADE_WORDS.includes(w)));
    expect(hits.filter((n) => !ALLOWED_NAMES.includes(n))).toEqual([]);
    expect(cols.filter((n) => /title/i.test(n))).toEqual(['memberships.title']);
  });

  it('no stored status of a case, request, quote or room is an order, acceptance, signature or payment state [T11; 4.2 states]', async () => {
    const defs = (await t.sqlAdmin("select pg_get_constraintdef(oid) as def from pg_constraint where contype = 'c' and conrelid in ('cases'::regclass, 'rfqs'::regclass, 'quotes'::regclass, 'rooms'::regclass, 'room_agenda_items'::regclass, 'room_participants'::regclass)")).map((r: any) => r.def as string).join(' ');
    expect(defs).toMatch(/Discussion open/);
    expect(defs).not.toMatch(/'(accepted|ordered|order placed|signed|paid|settled|executed|contracted)'/i);
  });

  for (const who of ['ana', 'cara'] as const) {
    it(`${who}'s room page has no button, link or form for an order, payment, acceptance, signature, custody, title, fee, escrow or transfer; the boundary sentence is there [T11; 3.3 G-Boundary "no button"; contract 8.4 \`room-boundary\`]`, async () => {
      const page = (await s[who].get(ROOM_URL)).body;
      expect(page).toContain('data-testid="room-boundary"');
      expectNoTradeControl(page, `${who} room`);
    });

    it(`${who}'s case page and desk have no such button, link or form either [T11]`, async () => {
      expectNoTradeControl((await s[who].get(C)).body, `${who} case`);
      expectNoTradeControl((await s[who].get('/desk')).body, `${who} desk`);
    });
  }

  it('the not-selected supplier\'s case page and the control tower have no such control [T11]', async () => {
    expectNoTradeControl((await s.ben.get(C)).body, 'ben case');
    expectNoTradeControl((await (await t.as('priya')).get('/tower')).body, 'tower');
  });

  it('after the discussion is closed the room page still offers no such control, and the trade paths still answer 404 [T11; contract 8.1 `room.close`]', async () => {
    await ok(roomAct(s.ana, 'room.close', { reason: CLOSE_REASON }));
    const page = (await s.ana.get(ROOM_URL)).body;
    expect(page).toContain('data-testid="room-closed"');
    expectNoTradeControl(page, 'closed room');
    for (const path of [`${C}/room/accept`, `${C}/room/sign`, `${C}/room/pay`, '/orders', '/api/orders']) {
      expect((await s.ana.get(path)).status).toBe(404);
      expect((await s.ana.post(path, {})).status).toBe(404);
    }
    expect(await count(t, 'rooms')).toBe(1);
  });
});

describe('T11 the confirmation page', () => {
  it('says what opening does NOT do, and its only action posts to the discussion route: no accept, sign, order or pay control [T11; job file Task 2; contract 8 "does not accept a quote, sign, order or move funds", 8.4]', async () => {
    const t = await createTestApp();
    try {
      const s = await playStory(t);
      await review(t, s.ana);
      const page = (await s.ana.get(`${C}/discussion/new?revision=${s.c1.revisionId}`)).body;
      expect(text(page)).toMatch(/does not accept the quote, sign, order or move funds/i);
      expectNoTradeControl(page, 'confirmation');
      const submit = /<button[^>]*data-testid="od-submit"[^>]*>([\s\S]*?)<\/button>/.exec(page);
      expect(text(submit?.[1] ?? '').trim()).toBe('Open discussion as Ardent Vale Bullion (A)');
      expect([...page.matchAll(/<form\b[^>]*action="([^"]*)"/g)].map((m) => m[1]).filter((a) => a !== '/sign-out')).toEqual([`${C}/discussion`]);
      expectNoTradeControl((await s.ana.get(C)).body, 'case page before opening');
    } finally { await t.close(); }
  });
});
