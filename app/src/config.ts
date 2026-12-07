// Runtime setup: which database, where its files live, and the local cookie secret.
import 'dotenv/config';
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPglite, openPostgres, type Db } from './db/db.js';
import { migrateUp } from './db/migrate.js';
import { seed, isSeeded } from '../seed/seed.js';

export const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
// Where the PGlite files and their lock live. PMGT_DATA_DIR is set only by `npm run release-check`, so that its live
// walk uses a throw-away database and never touches the demo database in app/.pglite.
const DATA_DIR = process.env.PMGT_DATA_DIR?.trim() || APP_DIR;

export async function openConfiguredDb(): Promise<Db> {
  const url = process.env.DATABASE_URL?.trim();
  if (url) return openPostgres(url);
  const dir = join(DATA_DIR, '.pglite');
  mkdirSync(dir, { recursive: true });
  takePgliteLock();
  const db = await openPglite(dir);
  const close = db.close;
  return { ...db, async close() { await close(); releasePgliteLock(); } };
}

// Only one program may open app/.pglite at a time (two would damage it). A small lock file holds the owner's process id.
const LOCK = join(DATA_DIR, '.local', 'pglite.lock');

function takePgliteLock() {
  mkdirSync(dirname(LOCK), { recursive: true });
  if (existsSync(LOCK)) {
    const pid = Number(readFileSync(LOCK, 'utf8').trim());
    let alive = false;
    if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) {
      try { process.kill(pid, 0); alive = true; } catch (e: any) { alive = e?.code === 'EPERM'; }
    }
    if (alive) {
      console.error(`The demo database (app/.pglite) is already open in another program (process ${pid}).`);
      console.error('Stop the other demo first (Ctrl+C in its PowerShell window), then try again.');
      process.exit(1);
    }
  }
  writeFileSync(LOCK, String(process.pid));
  process.on('exit', releasePgliteLock);
}

function releasePgliteLock() {
  try { if (existsSync(LOCK) && readFileSync(LOCK, 'utf8').trim() === String(process.pid)) unlinkSync(LOCK); } catch { /* ignore */ }
}

/** Fail early, before the database is opened, if the port is taken. */
export async function assertPortFree(port: number): Promise<void> {
  const free = await new Promise<boolean>((resolve) => {
    const srv = createServer();
    srv.once('error', () => resolve(false));
    srv.listen({ port, host: 'localhost' }, () => srv.close(() => resolve(true)));
  });
  if (!free) {
    console.error(`Port ${port} is already in use. Is the demo already running in another window? Stop it, or start on another port (see SETUP-WINDOWS.md, "Port 3027 is taken").`);
    process.exit(1);
  }
}

/** Create the schema if needed, apply migrations, seed an empty database. */
export async function prepareDb(db: Db): Promise<{ applied: string[]; seeded: boolean }> {
  return db.tx(async (tx) => {
    const applied = await migrateUp(tx);
    let seeded = false;
    if (!(await isSeeded(tx))) { await seed(tx); seeded = true; }
    return { applied, seeded };
  });
}

/** A random secret generated on first run and kept in app/.local/ (not committed). */
export function localSecret(): string {
  const dir = join(APP_DIR, '.local');
  const file = join(dir, 'cookie-secret');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  mkdirSync(dir, { recursive: true });
  const s = randomBytes(32).toString('hex');
  writeFileSync(file, s, { mode: 0o600 });
  return s;
}
