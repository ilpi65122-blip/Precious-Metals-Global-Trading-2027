import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Tx } from './db.js';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'migrations');

function files(suffix: '.up.sql' | '.down.sql') {
  return readdirSync(MIGRATIONS).filter((f) => f.endsWith(suffix)).sort();
}

export async function migrateUp(tx: Tx): Promise<string[]> {
  await tx.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await tx.query<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name));
  const applied: string[] = [];
  for (const f of files('.up.sql')) {
    const name = f.replace('.up.sql', '');
    if (done.has(name)) continue;
    await tx.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
    await tx.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    applied.push(name);
  }
  return applied;
}

export async function migrateDown(tx: Tx): Promise<string[]> {
  await tx.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await tx.query<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name));
  const reverted: string[] = [];
  for (const f of files('.down.sql').reverse()) {
    const name = f.replace('.down.sql', '');
    if (!done.has(name)) continue;
    await tx.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
    await tx.query('DELETE FROM schema_migrations WHERE name = $1', [name]);
    reverted.push(name);
  }
  return reverted;
}

/** Drop everything in public and rebuild from migrations + seed, in the caller's transaction. */
export async function rebuildSchema(tx: Tx, seed: (tx: Tx) => Promise<void>) {
  await tx.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await tx.exec('GRANT USAGE ON SCHEMA public TO public');
  await migrateUp(tx);
  await seed(tx);
}
