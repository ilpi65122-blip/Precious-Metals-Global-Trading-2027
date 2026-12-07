// npm run demo: create the database if needed, migrate, seed, start on http://localhost:PORT.
import { openConfiguredDb, prepareDb, localSecret, assertPortFree } from './config.js';
import { buildApp } from './app.js';

const port = Number(process.env.PORT || 3027);
await assertPortFree(port);
const db = await openConfiguredDb();
const { applied, seeded } = await prepareDb(db);
const app = await buildApp({ db, cookieSecret: localSecret() });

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
console.log('  PMGT 2027 · SYNTHETIC DEMO (m1 Spine, m2 Requests and quotes, m3 Compare and correct, m4 Discussion room)');
console.log(`  Database: ${db.kind === 'postgres' ? 'PostgreSQL (DATABASE_URL)' : 'PGlite (app/.pglite)'}`);
console.log(`  Migrations applied now: ${applied.length ? applied.join(', ') : 'none (up to date)'}; seed ${seeded ? 'written' : 'already present'}`);
console.log(`  Open http://localhost:${port} in your browser. Press Ctrl+C to stop.`);
console.log('');

const stop = async () => { await app.close(); await db.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
