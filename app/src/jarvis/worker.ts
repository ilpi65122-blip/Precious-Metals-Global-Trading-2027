// The JARVIS worker: a separate program. It knows one URL and one token; it has no database access and imports
// nothing from the app but its own sentence rules. Loop: read unacknowledged events → propose tasks → acknowledge.
// A crash between "propose" and "acknowledge" is safe: the event comes again and the server keeps one task.
import { compose, type WorkerEvent } from './compose.js';

export interface ServiceClient {
  get(path: string): Promise<{ status: number; json: any }>;
  post(path: string, body?: unknown): Promise<{ status: number; json: any }>;
}

export function httpClient(base: string, token: string): ServiceClient {
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    let json: any = null; try { json = await r.json(); } catch { /* not JSON */ }
    return { status: r.status, json };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}) };
}

/** One pass. `crashBeforeAck` is for the replay test (T15): stop after the first proposal, before the acknowledgement. */
export async function runOnce(client: ServiceClient, opts: { crashBeforeAck?: boolean } = {}): Promise<{ paused: boolean; events: number; proposed: number; refused: number }> {
  const poll = await client.get('/jarvis-api/events');
  if (poll.status !== 200) throw new Error(`JARVIS service refused the worker (${poll.status})`);
  const out = { paused: !!poll.json.paused, events: 0, proposed: 0, refused: 0 };
  for (const ev of poll.json.events as WorkerEvent[]) {
    for (const p of compose(ev)) {
      const r = await client.post('/jarvis-api/tasks', { eventSeq: ev.seq, ...p });
      if (r.status === 409) return out; // paused in between: the event stays for later
      if (r.status === 200) out.proposed += r.json.created ? 1 : 0; else out.refused += 1;
      if (opts.crashBeforeAck) throw new Error('simulated crash before the acknowledgement');
    }
    const a = await client.post(`/jarvis-api/events/${ev.seq}/ack`);
    if (a.status === 409) return out;
    out.events += 1;
  }
  return out;
}

// Started as a program (npm run jarvis, or by npm run demo): poll once a second until stopped.
if (process.env.PMGT_JARVIS_RUN === '1') {
  const base = process.env.PMGT_URL || `http://localhost:${process.env.PORT || 3027}`;
  const token = process.env.PMGT_JARVIS_TOKEN || '';
  if (!token) { console.error('JARVIS worker: PMGT_JARVIS_TOKEN is not set.'); process.exit(1); }
  const client = httpClient(base, token);
  // Started by `npm run demo` (PMGT_JARVIS_CHILD=1): if the demo cannot be reached ten times in a row it is gone (for
  // example its window was closed), so this program stops too. Started by hand, it keeps trying.
  const child = process.env.PMGT_JARVIS_CHILD === '1';
  let warned = false; let misses = 0;
  const tick = async () => {
    try { await runOnce(client); warned = false; misses = 0; } catch (e: any) {
      if (!warned) { console.error(`  JARVIS worker: cannot reach the app (${e?.message ?? e}). Trying again every second.`); warned = true; }
      if (child && ++misses >= 10) { console.error('  JARVIS worker: the demo is gone. Stopping.'); process.exit(0); }
    }
  };
  console.log(`  JARVIS worker (simulated, rule-based): a separate program, reading ${base}/jarvis-api with a token. No database access.`);
  setInterval(tick, 1000);
  process.on('SIGINT', () => process.exit(0)); process.on('SIGTERM', () => process.exit(0));
}
