// A throwaway demo server for the browser test (T21): in-memory PGlite, fresh seed, port 3100.
import { openPglite } from '../db/db.js';
import { rebuildSchema } from '../db/migrate.js';
import { seed } from '../../seed/seed.js';
import { buildApp } from '../app.js';
import { randomBytes } from 'node:crypto';

const db = await openPglite();
await db.tx((tx) => rebuildSchema(tx, seed));
const app = await buildApp({ db, cookieSecret: randomBytes(32).toString('hex') });
await app.listen({ port: Number(process.env.PORT || 3100), host: '127.0.0.1' });
console.log(`test server on ${process.env.PORT || 3100}`);
