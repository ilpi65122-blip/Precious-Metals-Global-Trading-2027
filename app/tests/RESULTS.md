# Test results (m1 Spine)

SYNTHETIC DEMO. Date of the runs: **5 December 2026**. Where: the Claude cloud session (Linux, Node.js v22.23.5,
PostgreSQL 16.15), not Geo's Windows PC. Each run below was repeated by the checker from a fresh copy.

| File | Test (design review part 5) | Tests | PGlite (`npm test`) | PostgreSQL 16 (`npm run test:pg`) |
|---|---|---|---|---|
| `acceptance/t5-isolation.test.ts` | **T5** outsider and unassigned member isolation (Dev, Bo, Ben, Bea, Cara): "No cases", 404 on the case, its audit and events, RLS returns 0 rows | 44 | 44 passed | 44 passed |
| `acceptance/t13-transitions.test.ts` | **T13** transition table: generated allowed test + denied test per other persona for `case.open`, `case.cancel`, `membership.revoke`, `clock.advance`, `demo.reset`; buttons match `can{}` | 90 | 90 passed | 90 passed |
| `acceptance/t14-atomicity.test.ts` | **T14** atomicity: injected fault before the outbox (and before the audit) leaves nothing written | 9 | 9 passed | 9 passed |
| `acceptance/t22-revocation.test.ts` | **T22** revocation mid-session; other org's member 404; reason required 422 | 14 | 14 passed | 14 passed |
| `acceptance/extra-checks.test.ts` | Stale version 409, idempotency, immutable audit, operator role reads only the two views, one audit + one outbox per action, denied audit, no float columns, demo clock timestamps, static scan "no direct writes outside the engine" | 38 | 38 passed | 38 passed |
| `engine/smoke.test.ts` | Walkthrough of Task steps 2 to 8 through the routes (main session) | 1 | 1 passed | 1 passed |
| `a11y/t21-accessibility.spec.ts` | **T21** accessibility (Playwright, Chromium): keyboard only through sign-in, desk, case, console, tower; visible focus; labelled fields; 1440 × 900, 390 × 844, 200 % zoom | 3 | 3 passed (PGlite) | not run on PostgreSQL (T21 checks the screens, not the database) |
| **Total** | | **199** | **199 passed, 0 failed, 0 not run** | **196 passed, 0 failed, 3 not run (T21)** |

The acceptance tests (T5, T13, T14, T22, extra checks) were written by the test-writer helper from
`app/docs/api-contract.md` and the design review, not from the code. Its first run found one bug
(`clock.advance` accepted the text `"2"` as hours on the JSON API); fixed and rerun.

T21 ran with an installed Chromium (`PMGT_CHROMIUM_PATH`), because the Playwright download is blocked in the cloud session.
The checker also walked T21 by hand (keyboard only) at 1440 × 900, 390 × 844 and 720 × 450 at 2× (200 % zoom).

**Not run yet:** anything on Windows (`npm run demo`, `npm test`, `npm run test:pg`, `npm run test:a11y`). Geo's try on the PC
is the first Windows run.
