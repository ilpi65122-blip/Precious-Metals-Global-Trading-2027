// npm run demo:reset: drop and rebuild the demo database from the migrations and the seed (demo only).
// Stop the demo first when it uses PGlite (one program at a time can open app/.pglite).
import { openConfiguredDb } from '../config.js';
import { rebuildDemo } from '../engine/workflow.js';

const db = await openConfiguredDb();
await db.tx((tx) => rebuildDemo(tx, null));
await db.close();
console.log('Demo reset: database rebuilt from the migrations and the seed. Clock D0 09:00, no cases.');
