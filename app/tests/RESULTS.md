# Test results (m1 Spine + m2 Requests and quotes)

SYNTHETIC DEMO. Date of the m2 runs: **5 December 2026**. Where: the Claude cloud session (Linux, Node.js v22,
PostgreSQL 16), not Geo's Windows PC.

## m2 (branch `m2-rfq-quotes`)

| File | Test (design review part 5; instruction m2 "Output") | Tests | PGlite (`npm test`) | PostgreSQL 16 (`npm run test:pg`) |
|---|---|---|---|---|
| `acceptance/m2-t1-privacy.test.ts` | **T1** quote privacy on the m2 surfaces: desk, case page, API, direct ids (404), audit, events, RLS (0 foreign rows), Bo / Dev / Bea / reviewers, operator sees no price or term | 98 | 98 passed | 98 passed |
| `acceptance/m2-t2-expiry.test.ts` | **T2** expired offers (m2 part) and the sweep's events; second run (B valid until D5 → request expires D4 17:00) | 29 | 29 passed | 29 passed |
| `acceptance/m2-t3-revocation.test.ts` | **T3** (a) invitation revoked, (b) membership revoked with the case assignment in the same step | 37 | 37 passed | 37 passed |
| `acceptance/m2-t6-units.test.ts` | **T6** units and decimals, **T23** price basis / currency | 54 | 54 passed | 54 passed |
| `acceptance/m2-t10-revision-window.test.ts` | **T10** revision window, immutable revisions, withdraw | 22 | 22 passed | 22 passed |
| `acceptance/m2-t25-t26-eligibility.test.ts` | **T25** suspended supplier, **T26** invite rules | 36 | 36 passed | 36 passed |
| `acceptance/m2-t13-transitions.test.ts` | **T13** m2 rows: allowed + denied per persona for ten actions; buttons match `can{}` | 147 | 147 passed | 147 passed |
| `acceptance/m2-t14-atomicity.test.ts` | **T14** m2 rows: injected failure in publish, submit, revise, clock move with sweep | 11 | 11 passed | 11 passed |
| `acceptance/m2-extra-checks.test.ts` | Stale version, idempotent publish / submit / revise, gap rows and counts, one audit + one outbox per success, sample loader | 60 | 60 passed | 60 passed |
| `engine/m2-smoke.test.ts` | Sample story and expiry through the engine (main session) | 2 | 2 passed | 2 passed |
| m1 files (below), rerun | T5, T13, T14, T22 (the m1 open check "rerun T22" is closed by this run and by T3 (b)), extra checks, smoke | 196 | 196 passed | 196 passed |
| `a11y/t21-accessibility.spec.ts` + `a11y/t21-m2-forms.spec.ts` | **T21** keyboard only; m2: request form and quote form at 1440 × 900 and 390 × 844 | 5 | 5 passed (PGlite) | not run on PostgreSQL (T21 checks the screens, not the database) |
| **Total** | | **697** | **697 passed, 0 failed, 0 not run** | **692 passed, 0 failed, 5 not run (T21)** |

The m2 acceptance tests were written by the test-writer helper from `app/docs/api-contract.md` and the design review, not
from the code. Its first run: 492 of 494 passed and 2 found real faults, both fixed and rerun: (1) a unit price so small
that the goods total rounds to 0.00 answered 500 (now 422); (2) after the quote deadline the API still said
`can.invite: true` while the page had removed the form (now false in both).

m1 tests changed because m2 changes the rule they tested (four assertions): `t13-transitions.test.ts` compares `can{}`
with "contains" instead of "equals" (m2 adds flags), and `engine/smoke.test.ts` expects the next action `Publish request`
(was `Publish request (comes in m2)`).

Not tested, and why: "Decide-by passed" cannot be reached in m2 (it needs a correction, m3); expiry "checked at use"
cannot be separated from the sweep through the API (every clock move runs the sweep first).

**Not run yet:** anything of m2 on Windows. Geo's try on the PC is the first Windows run.

## m1 (as saved on `main`)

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
