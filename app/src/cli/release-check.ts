// npm run release-check: the m6 release check in one command, for Windows, macOS and Linux.
// SYNTHETIC DEMO. It runs what can be run on this computer, skips (and says so) what cannot, and writes
// app/release-check-result.md (not committed). It never touches the demo database in app/.pglite: the live walk
// uses a throw-away folder. It sends nothing anywhere.
//
// Steps: 1 repo hygiene · 2 type check · 3 tests on PGlite · 4 tests on PostgreSQL (only with PMGT_TEST_DATABASE_URL)
//        5 migrations down and up again · 6 live walk: the real demo program + the JARVIS worker as its own process
//          (on PGlite, and again on PostgreSQL with PMGT_TEST_DATABASE_URL)
//        7 browser tests T21 (only if a Chromium, Chrome or Edge is found).
// Options: --quick (skip 3, 4 and 7) · --only=6 (one step).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir, platform, release } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const quick = args.includes('--quick');
const only = args.find((a) => a.startsWith('--only='))?.slice(7);

type Status = 'passed' | 'FAILED' | 'skipped';
interface Row { n: number; name: string; status: Status; detail: string; seconds: number }
const rows: Row[] = [];

function sh(cmd: string, env: Record<string, string> = {}): { code: number; out: string } {
  const r = spawnSync(cmd, { cwd: APP, shell: true, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 256 * 1024 * 1024 });
  return { code: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}
const plain = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, '');
function vitestCounts(out: string): string {
  const t = plain(out);
  const files = t.match(/Test Files\s+(.+)/)?.[1]?.trim(); const tests = t.match(/\n\s*Tests\s+(.+)/)?.[1]?.trim();
  return files && tests ? `tests: ${tests}; files: ${files}` : plain(out).trim().split('\n').slice(-6).join(' / ');
}
async function step(n: number, name: string, run: () => Promise<{ status: Status; detail: string }>) {
  if (only && only !== String(n)) return;
  process.stdout.write(`\n[${n}/7] ${name} ...\n`);
  const t0 = Date.now();
  let r: { status: Status; detail: string };
  try { r = await run(); } catch (e: any) { r = { status: 'FAILED', detail: String(e?.message ?? e).slice(0, 600) }; }
  const row = { n, name, ...r, seconds: Math.round((Date.now() - t0) / 1000) };
  rows.push(row);
  console.log(`      ${row.status}: ${row.detail}`);
}
const skip = (detail: string) => ({ status: 'skipped' as Status, detail });
const need = (cond: unknown, msg: string) => { if (!cond) throw new Error(msg); };

// ---- 1 repo hygiene -------------------------------------------------------------------------------------------------
await step(1, 'Repo hygiene (no secrets, no database files, no dependencies in Git)', async () => {
  const top = sh('git rev-parse --show-toplevel'); const ls = sh('git ls-files -z --full-name :/');
  if (top.code !== 0 || ls.code !== 0) return skip('not a Git folder, or Git is not installed');
  const ROOT = top.out.trim().split('\n')[0];
  const files = ls.out.split('\0').filter(Boolean);
  const bad = files.filter((f) => /(^|\/)\.env($|\.(?!example$))/.test(f) || /(^|\/)(node_modules|\.pglite|\.local|pgdata)\//.test(f) || /\.(log|sqlite|db)$/.test(f));
  const secret = /(-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-[A-Za-z0-9_-]{20,}|\bAKIA[0-9A-Z]{16}\b|\bghp_[A-Za-z0-9]{30,}|postgres:\/\/[^:\s/]+:(?!YOUR_LOCAL_PASSWORD|pmgt-local-test)[^@\s]{6,}@(?!localhost|127\.0\.0\.1))/;
  const hits: string[] = [];
  for (const f of files) {
    if (/\.(png|jpg|jpeg|pdf|ico|woff2?)$/i.test(f)) continue;
    let text = ''; try { text = readFileSync(join(ROOT, f), 'utf8'); } catch { continue; }
    if (secret.test(text)) hits.push(f);
  }
  need(!bad.length, `files that must not be in Git: ${bad.join(', ')}`);
  need(!hits.length, `text that looks like a key or a remote database password in: ${hits.join(', ')}`);
  const env = existsSync(join(APP, '.env.example')) ? readFileSync(join(APP, '.env.example'), 'utf8') : '';
  need(/^DATABASE_URL=\s*$/m.test(env) && /^PMGT_JARVIS_TOKEN=\s*$/m.test(env), '.env.example must have empty DATABASE_URL and PMGT_JARVIS_TOKEN');
  return { status: 'passed', detail: `${files.length} files in Git: no .env, no database or log file, no node_modules, no key-like text; .env.example has empty values` };
});

// ---- 2 type check ---------------------------------------------------------------------------------------------------
await step(2, 'Type check', async () => {
  const r = sh('npx tsc --noEmit -p .');
  need(r.code === 0, plain(r.out).trim().split('\n').slice(0, 5).join(' / '));
  return { status: 'passed', detail: 'tsc --noEmit: no errors' };
});

// ---- 3 tests on PGlite ----------------------------------------------------------------------------------------------
await step(3, 'All tests on PGlite (npm test)', async () => {
  if (quick) return skip('--quick');
  const r = sh('npx vitest run');
  const d = vitestCounts(r.out);
  need(r.code === 0, d);
  return { status: 'passed', detail: d };
});

// ---- 4 tests on PostgreSQL ------------------------------------------------------------------------------------------
await step(4, 'All tests on PostgreSQL (npm run test:pg)', async () => {
  if (quick) return skip('--quick');
  const url = process.env.PMGT_TEST_DATABASE_URL?.trim();
  if (!url) return skip('PMGT_TEST_DATABASE_URL is not set. Set it to a database that may be wiped (never the demo database) to run this step');
  const r = sh('npx vitest run --config vitest.pg.config.ts', { DATABASE_URL: url });
  const d = vitestCounts(r.out);
  need(r.code === 0, d);
  return { status: 'passed', detail: d };
});

// ---- 5 migrations down and up ---------------------------------------------------------------------------------------
await step(5, 'Migrations: all down, then all up again (throw-away PGlite database)', async () => {
  const { openPglite } = await import('../db/db.js');
  const { migrateUp, migrateDown } = await import('../db/migrate.js');
  const { seed } = await import('../../seed/seed.js');
  const db = await openPglite();
  try {
    const up1 = await db.tx((tx) => migrateUp(tx));
    await db.tx((tx) => seed(tx));
    const down = await db.tx((tx) => migrateDown(tx));
    const left = await db.tx((tx) => tx.query(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_name NOT LIKE 'schema_migrations%'`));
    const up2 = await db.tx((tx) => migrateUp(tx));
    await db.tx((tx) => seed(tx));
    need(up1.length === up2.length && down.length === up1.length, `up ${up1.length}, down ${down.length}, up again ${up2.length}`);
    need(left[0].n === 0, `${left[0].n} tables were left after all down files`);
    return { status: 'passed', detail: `${up1.length} up, ${down.length} down (no table left), ${up2.length} up again, seed written twice` };
  } finally { await db.close(); }
});

// ---- 6 live walk ----------------------------------------------------------------------------------------------------
async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer(); s.once('error', reject);
    s.listen({ port: 0, host: 'localhost' }, () => { const p = (s.address() as any).port; s.close(() => resolve(p)); });
  });
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function liveWalk(pgUrl: string | null): Promise<string> {
  const port = await freePort();
  const dataDir = mkdtempSync(join(tmpdir(), 'pmgt-release-check-'));
  const base = `http://localhost:${port}`;
  let log = '';
  const env: Record<string, string | undefined> = { ...process.env, PORT: String(port), PMGT_DATA_DIR: dataDir, DATABASE_URL: pgUrl ?? '', PMGT_JARVIS: '', PMGT_JARVIS_TOKEN: '' };
  if (pgUrl) { const r = sh('npx tsx src/cli/reset.ts', { DATABASE_URL: pgUrl }); need(r.code === 0, `could not rebuild the PostgreSQL test database: ${plain(r.out).slice(-300)}`); }
  const demo = spawn(process.execPath, ['--import', 'tsx', join(APP, 'src', 'main.ts')], { cwd: APP, env, stdio: ['ignore', 'pipe', 'pipe'] });
  demo.stdout.on('data', (d) => { log += d; }); demo.stderr.on('data', (d) => { log += d; });
  const done: string[] = [];
  try {
    for (let i = 0; i < 120 && !log.includes(`http://localhost:${port}`); i++) { need(demo.exitCode === null, `the demo stopped at start: ${plain(log).slice(-400)}`); await sleep(250); }
    need(log.includes(`http://localhost:${port}`), 'the demo did not start within 30 seconds');
    for (let i = 0; i < 40 && !/JARVIS worker \(simulated, rule-based\)/.test(log); i++) await sleep(250);
    need(/JARVIS worker \(simulated, rule-based\)/.test(log), 'the JARVIS worker did not print its start line');
    done.push('demo and worker started');

    const jar: Record<string, string> = {};
    const signIn = async (persona: string) => {
      const r = await fetch(`${base}/sign-in`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `persona=${persona}` });
      const c = r.headers.getSetCookie?.()[0]?.split(';')[0]; need(c, `sign-in as ${persona} gave no session`); jar[persona] = c!;
    };
    const call = async (persona: string, method: 'GET' | 'POST', path: string, body?: unknown) => {
      const r = await fetch(base + path, { method, redirect: 'manual', headers: { cookie: jar[persona], ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
      const text = await r.text(); let json: any = null; try { json = JSON.parse(text); } catch { /* a page */ }
      return { status: r.status, json, text };
    };
    const until = async (what: string, f: () => Promise<boolean>) => { for (let i = 0; i < 80; i++) { if (await f()) return; await sleep(250); } throw new Error(`timed out waiting for: ${what}`); };
    for (const p of ['priya', 'ana', 'ben', 'cara', 'dev']) await signIn(p);
    const C = 'PMGT-2027-001';
    const version = async () => (await call('ana', 'GET', `/api/cases/${C}`)).json.case.version as number;
    const act = (who: string, action: string, payload: unknown, expectedVersion?: number) => call(who, 'POST', '/api/actions', { action, caseId: C, expectedVersion, payload });

    // The worker's routes need its token; a signed-in person has none.
    need((await fetch(`${base}/jarvis-api/events`)).status === 401, '/jarvis-api/events without a token must answer 401');
    need((await fetch(`${base}/jarvis-api/events`, { headers: { authorization: 'Bearer wrong-token-wrong-token' } })).status === 401, 'a wrong token must answer 401');
    done.push('worker routes closed without the token');

    need((await call('priya', 'POST', '/api/demo/sample')).status === 200, 'loading the sample story failed');
    let tower: any;
    await until('the worker to write its first tasks', async () => { tower = (await call('priya', 'GET', '/api/tower/jarvis')).json.jarvis; return tower.tasks >= 5 && tower.eventsBehind === 0; });
    need(tower.state === 'online' && tower.refused === 0, `tower: ${JSON.stringify(tower)}`);
    done.push(`sample story loaded; tower: online, ${tower.tasks} tasks, 0 refused`);

    const snap = await act('ana', 'comparison.snapshot', {}, await version());
    need(snap.status === 200, `review: ${snap.status} ${snap.text.slice(0, 200)}`);
    const asked = await act('ana', 'jarvis.explain.request', { snapshotId: snap.json.result.snapshotId }, await version());
    need(asked.status === 200, `ask: ${asked.status} ${asked.text.slice(0, 200)}`);
    let ex: any;
    await until('the explanation', async () => { ex = (await call('ana', 'GET', `/api/cases/${C}/jarvis`)).json.jarvis.tasks.find((t: any) => t.kind === 'comparison_explanation'); return !!ex; });
    need(ex.lines.length === 6 && ex.lines.every((l: any) => l.cites.length >= 1), 'the explanation must have six lines, each with a citation');
    need(!/\b(best|cheapest|recommend\w*|winner|should)\b/i.test(JSON.stringify(ex.lines)), 'a ranking or advice word in the explanation');
    need(ex.drafts.length === 1 && ex.drafts[0].status === 'pending', 'one pending draft expected');
    done.push('Ana reviewed and asked; the worker answered with six cited lines and one draft');

    const cj = (await call('cara', 'GET', `/api/cases/${C}/jarvis`)).json.jarvis;
    need(cj.tasks.every((t: any) => t.kind === 'completeness_check') && !JSON.stringify(cj).includes('"drafts":[{'), 'Cara must see only her own completeness check');
    for (const who of ['ben', 'cara', 'dev', 'priya']) need((await call(who, 'GET', `/api/jarvis/tasks/${ex.id}`)).status === 404, `${who} must get 404 on Ana's explanation`);
    need((await call('dev', 'GET', `/api/cases/${C}`)).status === 404 && (await call('priya', 'GET', `/api/cases/${C}/jarvis`)).status === 404, 'the outsider and the operator must get 404 on the case');
    need((await call('ben', 'GET', `/api/cases/${C}/comparison`)).status === 404, 'a supplier must get 404 on the comparison');
    done.push('privacy: suppliers, outsider and operator get 404 on the explanation, the comparison, the case');

    const ok = await act('ana', 'jarvis.draft.approve', { draftId: ex.drafts[0].id }, await version());
    need(ok.status === 200, `approve: ${ok.status} ${ok.text.slice(0, 200)}`);
    need((await call('ana', 'GET', `/api/cases/${C}`)).json.case.status === 'Correction requested', 'the case must read "Correction requested"');
    need((await call('cara', 'GET', '/api/jarvis/queue')).json.previews.length === 1, 'Cara must have one notification preview');
    done.push('draft approved: correction requested, one preview for Cara (nothing sent)');

    need((await call('priya', 'POST', '/api/actions', { action: 'jarvis.pause', payload: {} })).status === 200, 'pause failed');
    need((await call('priya', 'GET', '/api/tower/jarvis')).json.jarvis.state === 'paused', 'tower must read paused');
    need((await call('ben', 'POST', '/api/actions', { action: 'jarvis.resume', payload: {} })).status !== 200, 'a supplier must not resume JARVIS');
    need((await call('priya', 'POST', '/api/actions', { action: 'jarvis.resume', payload: {} })).status === 200, 'resume failed');
    await until('JARVIS online again', async () => (await call('priya', 'GET', '/api/tower/jarvis')).json.jarvis.state === 'online');
    done.push('pause and resume by the operator only');

    for (const page of ['/', '/desk', `/cases/${C}`]) need((await call('ana', 'GET', page)).status === 200, `page ${page} did not open`);
    const pageText = (await call('ana', 'GET', `/cases/${C}`)).text;
    need(pageText.includes('SYNTHETIC DEMO') && pageText.includes('SIMULATED JARVIS'), 'the labels SYNTHETIC DEMO and SIMULATED JARVIS must be on the case page');
    done.push('pages open and carry the labels');
  } finally {
    demo.kill('SIGINT');
    for (let i = 0; i < 40 && demo.exitCode === null; i++) await sleep(250);
    if (demo.exitCode === null) demo.kill();
    await sleep(500);
    try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* Windows may hold the folder a moment longer */ }
  }
  return done.join('; ');
}

await step(6, 'Live walk: the demo program and the JARVIS worker as its own process (throw-away database)', async () => {
  const lite = await liveWalk(null);
  const url = process.env.PMGT_TEST_DATABASE_URL?.trim();
  if (!url) return { status: 'passed', detail: `On PGlite: ${lite}. On PostgreSQL: not run (PMGT_TEST_DATABASE_URL is not set)` };
  await liveWalk(url);
  return { status: 'passed', detail: `On PGlite: ${lite}. On PostgreSQL: the same walk, passed` };
});

// ---- 7 browser tests ------------------------------------------------------------------------------------------------
await step(7, 'Browser tests T21: keyboard only, 1440 × 900 and 390 × 844 (npm run test:a11y)', async () => {
  if (quick) return skip('--quick');
  const pf = process.env['ProgramFiles'] ?? 'C:\\Program Files'; const pf86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const candidates = [process.env.PMGT_CHROMIUM_PATH, `${pf86}\\Microsoft\\Edge\\Application\\msedge.exe`, `${pf}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${pf}\\Google\\Chrome\\Application\\chrome.exe`, `${pf86}\\Google\\Chrome\\Application\\chrome.exe`,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].filter((p): p is string => !!p);
  const browser = candidates.find((p) => existsSync(p));
  const r = sh('npx playwright test --trace off', browser ? { PMGT_CHROMIUM_PATH: browser } : {});
  const t = plain(r.out);
  if (r.code !== 0 && /Executable doesn't exist|browserType\.launch/.test(t) && !browser) return skip('no browser found. Run "npx playwright install chromium" once, or set PMGT_CHROMIUM_PATH to a Chrome or Edge .exe');
  const passed = t.match(/(\d+) passed/)?.[1] ?? '0'; const failed = t.match(/(\d+) failed/)?.[1] ?? '0';
  need(r.code === 0, `${passed} passed, ${failed} failed: ${t.trim().split('\n').slice(-8).join(' / ').slice(0, 500)}`);
  return { status: 'passed', detail: `${passed} passed, 0 failed, with ${browser ? browser : "Playwright's own Chromium"} (opened without a window, on a test server with a throw-away database)` };
});

// ---- result ---------------------------------------------------------------------------------------------------------
const commit = plain(sh('git log -1 --format=%h%x20%s').out).trim().split('\n')[0] || 'unknown';
const branch = plain(sh('git branch --show-current').out).trim() || 'unknown';
const failed = rows.filter((r) => r.status === 'FAILED'); const skipped = rows.filter((r) => r.status === 'skipped');
const verdict = failed.length ? `FAILED (${failed.length} step${failed.length > 1 ? 's' : ''})` : skipped.length ? `passed, with ${skipped.length} step${skipped.length > 1 ? 's' : ''} skipped` : 'passed';
const md = [
  '# Release check result (m6)', '',
  'SYNTHETIC DEMO. Written by `npm run release-check` on this computer. Not committed to Git.', '',
  `- When: ${new Date().toISOString()}`,
  `- Computer: ${platform()} ${release()}, Node.js ${process.version}`,
  `- Code: branch \`${branch}\`, commit ${commit}`,
  `- Result: **${verdict}**`, '',
  '| # | Step | Result | Seconds | What ran |', '|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.n} | ${r.name} | ${r.status} | ${r.seconds} | ${r.detail.replace(/\|/g, '/').replace(/\s+/g, ' ')} |`), '',
  'Simulated in every step: the people, organizations, lots and amounts (currency "SYN"), the clock, sign-in without',
  'passwords, and JARVIS (rule-based, no AI model). Nothing was sent anywhere. This check says nothing about the open',
  'business and legal items (pricing, commissions, legal obligations, jurisdictions): they stay open.', '',
].join('\n');
const outFile = join(APP, 'release-check-result.md');
if (!only) writeFileSync(outFile, md);
console.log(`\nRelease check: ${verdict}.`);
for (const r of rows) console.log(`  ${String(r.n).padStart(2)}  ${r.status.padEnd(7)}  ${r.name}`);
if (!only) console.log(`\nWritten to ${outFile}`);
process.exit(failed.length ? 1 : 0);
