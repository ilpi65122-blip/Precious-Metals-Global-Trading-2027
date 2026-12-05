// npm run migrate (up) / npm run migrate:down (all down files, newest first).
import { openConfiguredDb } from '../config.js';
import { migrateUp, migrateDown } from '../db/migrate.js';

const dir = process.argv[2] === 'down' ? 'down' : 'up';
const db = await openConfiguredDb();
const done = await db.tx((tx) => (dir === 'up' ? migrateUp(tx) : migrateDown(tx)));
await db.close();
console.log(`${dir}: ${done.length ? done.join(', ') : 'nothing to do'}`);
