// npm run demo: create the database if needed, migrate, seed, start on http://localhost:PORT.
import { openConfiguredDb, prepareDb, localSecret, assertPortFree } from './config.js';
import { buildApp } from './app.js';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const port = Number(process.env.PORT || 3027);
await assertPortFree(port);
const db = await openConfiguredDb();
const { applied, seeded } = await prepareDb(db);
// m5: the JARVIS worker's token. From .env if set; otherwise a random one for this run, kept in memory only.
const jarvisToken = process.env.PMGT_JARVIS_TOKEN?.trim() || randomBytes(32).toString('hex');
const app = await buildApp({ db, cookieSecret: localSecret(), jarvisToken });

try {
  await app.listen({ port, host: 'localhost' });
} catch (e: any) {
  if (e?.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. Stop the other program or start with another port (see SETUP-WINDOWS.md, "Port 3027 is taken").`);
    process.exit(1);
  }
  throw e;
}
console.log('');
console.log('  PMGT 2027 · SYNTHETIC DEMO (m1 Spine, m2 Requests and quotes, m3 Compare and correct, m4 Discussion room, m5 JARVIS simulated)');
console.log(`  Database: ${db.kind === 'postgres' ? 'PostgreSQL (DATABASE_URL)' : 'PGlite (app/.pglite)'}`);
console.log(`  Migrations applied now: ${applied.length ? applied.join(', ') : 'none (up to date)'}; seed ${seeded ? 'written' : 'already present'}`);
console.log(`  Open http://localhost:${port} in your browser. Press Ctrl+C to stop.`);
console.log('');

// The JARVIS worker is a separate program (its own process): it gets the address and the token, nothing else.
let worker: ChildProcess | null = null;
if (process.env.PMGT_JARVIS === 'off') {
  console.log('  JARVIS worker: not started (PMGT_JARVIS=off). Every step still works by hand. Start it alone with: npm run jarvis');
} else {
  worker = spawn(process.execPath, ['--import', 'tsx', join(dirname(fileURLToPath(import.meta.url)), 'jarvis', 'worker.ts')], {
    stdio: 'inherit', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, PMGT_JARVIS_RUN: '1', PMGT_JARVIS_CHILD: '1', PMGT_URL: `http://localhost:${port}`, PMGT_JARVIS_TOKEN: jarvisToken },
  });
  worker.on('exit', (code) => { if (code) console.log(`  JARVIS worker stopped (code ${code}). The demo goes on without it.`); worker = null; });
}

const stop = async () => { worker?.kill(); await app.close(); await db.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
