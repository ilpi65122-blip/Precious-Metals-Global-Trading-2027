// Database access: PGlite (default, inside the app) or PostgreSQL (DATABASE_URL).
// Every unit of work is a transaction. Reads for pages and the API run as a restricted role with RLS.
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export interface Tx {
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
}

export interface Db {
  kind: 'pglite' | 'postgres';
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export async function openPglite(dataDir?: string): Promise<Db> {
  const lite = dataDir ? new PGlite(dataDir) : new PGlite();
  await lite.waitReady;
  return {
    kind: 'pglite',
    async tx(fn) {
      return lite.transaction(async (t) => {
        const tx: Tx = {
          async query(sql, params) { return (await t.query(sql, params as any[])).rows as any[]; },
          async exec(sql) { await t.exec(sql); },
        };
        return fn(tx);
      });
    },
    async close() { await lite.close(); },
  };
}

export async function openPostgres(url: string): Promise<Db> {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  // Fail early with a clear message if the database cannot be reached.
  const c = await pool.connect();
  c.release();
  return {
    kind: 'postgres',
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const tx: Tx = {
          async query(sql, params) { return (await client.query(sql, params as any[])).rows; },
          async exec(sql) { await client.query(sql); },
        };
        const out = await fn(tx);
        await client.query('COMMIT');
        return out;
      } catch (e) {
        try { await client.query('ROLLBACK'); } catch { /* connection may be gone */ }
        throw e;
      } finally {
        client.release();
      }
    },
    async close() { await pool.end(); },
  };
}

export type ReadScope =
  | { role: 'app'; userId: string; orgId: string }
  | { role: 'operator' };

/** Run reads under RLS: SET LOCAL ROLE plus app.user_id / app.org_id for this transaction only. */
export async function asReader<T>(db: Db, scope: ReadScope, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.tx(async (tx) => {
    if (scope.role === 'app') {
      await tx.query(`SELECT set_config('app.user_id', $1, true), set_config('app.org_id', $2, true)`, [scope.userId, scope.orgId]);
      await tx.exec('SET LOCAL ROLE pmgt_app');
    } else {
      await tx.exec('SET LOCAL ROLE pmgt_operator');
    }
    return fn(tx);
  });
}
