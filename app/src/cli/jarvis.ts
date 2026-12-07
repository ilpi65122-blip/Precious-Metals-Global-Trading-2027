// npm run jarvis: start only the JARVIS worker (a separate program) against a demo that is already running.
// It needs PMGT_JARVIS_TOKEN in .env, the same value the demo was started with (see SETUP-WINDOWS.md).
import 'dotenv/config';
process.env.PMGT_JARVIS_RUN = '1';
await import('../jarvis/worker.js');
