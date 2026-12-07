// A throwaway demo server for the browser test (T21): in-memory PGlite, fresh seed, port 3100.
import { openPglite } from '../db/db.js';
import { rebuildSchema } from '../db/migrate.js';
import { seed } from '../../seed/seed.js';
import { buildApp } from '../app.js';
import { randomBytes } from 'node:crypto';
import { runOnce, httpClient } from '../jarvis/worker.js';

const db = await openPglite();
await db.tx((tx) => rebuildSchema(tx, seed));
const jarvisToken = randomBytes(32).toString('hex');
const app = await buildApp({ db, cookieSecret: randomBytes(32).toString('hex'), jarvisToken });
await app.listen({ port: Number(process.env.PORT || 3100), host: '127.0.0.1' });
console.log(`test server on ${process.env.PORT || 3100}`);
// The JARVIS worker's loop, over HTTP with the token like the separate program (PMGT_JARVIS=off leaves it out).
if (process.env.PMGT_JARVIS !== 'off') {
  const client = httpClient(`http://127.0.0.1:${process.env.PORT || 3100}`, jarvisToken);
  setInterval(() => { runOnce(client).catch(() => { /* next second */ }); }, 300);
}
