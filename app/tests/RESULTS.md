# Test results (m1 Spine + m2 Requests and quotes + m3 Compare and correct + m4 Discussion room)

SYNTHETIC DEMO. Date of the m2 runs: **5 December 2026**. Where: the Claude cloud session (Linux, Node.js v22,
PostgreSQL 16), not Geo's Windows PC.

## m4 (on `main`)

Date of the m4 runs: **7 December 2026**, the Claude cloud session (Linux, Node.js v22, PostgreSQL 16), not Geo's Windows PC.

| File | Test (design review part 5; job file m4 "Output") | Tests | PGlite (`npm test`) | PostgreSQL 16 (`npm run test:pg`) |
|---|---|---|---|---|
| `acceptance/m4-t4-duplicate-room.test.ts` | **T4** one room per request: second open, double click, two at once, direct insert refused | 10 | 10 passed | 10 passed |
| `acceptance/m4-t19-acknowledge.test.ts` | **T19** every open gap acknowledged and carried into the agenda (D-2) | 16 | 16 passed | 16 passed |
| `acceptance/m4-gates.test.ts` | **T2 / T18 / T24** (`room.open` parts): each gate with its text (eligibility, window, validity, current, fresh review) | 17 | 17 passed | 17 passed |
| `acceptance/m4-room-open-effects.test.ts` | What opening writes: room, two participants, quote and request states, ribbons, events | 22 | 22 passed | 22 passed |
| `acceptance/m4-t12-private-room.test.ts` | **T12** room, thread, agenda and private notes hidden from everyone but the two participants; notes per organization | 24 | 24 passed | 24 passed |
| `acceptance/m4-t3-room-revocation.test.ts` | **T3** (room part) participant revoked, membership revoked, invitation revoked before opening | 26 | 26 passed | 26 passed |
| `acceptance/m4-t1-not-selected.test.ts` | **T1** (m4 rows) the supplier not selected learns neither who nor at what price | 12 | 12 passed | 12 passed |
| `acceptance/m4-t11-no-trade-path.test.ts` | **T11** no button, route, form or table for orders, payments, acceptance, signatures, custody, title or fees | 25 | 25 passed | 25 passed |
| `acceptance/m4-t13-transitions.test.ts` | **T13** (m4 rows) allowed + denied per persona for the seven new actions; buttons match `can{}` | 81 | 81 passed | 81 passed |
| `acceptance/m4-t14-atomicity.test.ts` | **T14** (m4 rows) injected failure in open, message, close | 7 | 7 passed | 7 passed |
| `acceptance/m4-extra-checks.test.ts` | Versions, one-time form keys, one audit + one outbox per success, limits, pages and form routes | 46 | 46 passed | 46 passed |
| `engine/m4-smoke.test.ts` | Open, discuss, close through the engine (main session) | 1 | 1 passed | 1 passed |
| m1 to m3 files (below), rerun | everything below | 949 | 949 passed | 949 passed |
| `a11y/t21-m4-room.spec.ts` + the three earlier T21 files | **T21** keyboard only; m4: confirmation page and room at 1440 × 900 and 390 × 844 | 9 | 9 passed (PGlite) | not run on PostgreSQL |
| **Total** | | **1245** | **1245 passed, 0 failed, 0 not run** | **1236 passed, 0 failed, 9 not run (T21)** |

The m4 acceptance tests were written by the test-writer helper from `app/docs/api-contract.md` section 8 and the design
review, not from the code. Its run found one real fault, fixed and rerun: a quote whose invitation had been revoked
before the discussion opened was marked "not selected" (it must stay as it was). One more test was added after the
checker's round (a participant whose own organization ended their membership is shown as "access ended").

Two faults were in the tests, not the app, and are fixed in the tests: (1) on PostgreSQL one test built a second test
app in the middle of a block and so rebuilt the one test database under 22 other tests (it now has its own block);
(2) the T11 check for the word "fee" in addresses sometimes matched a random id such as "…cea93fee13d7" (ids are now
taken out before the check).

m3 test changed because m4 changes what it tested: `m3-t7-gap.test.ts` expects the two new column fields `canOpen` and
`gaps` and the new `discussion` field of the comparison.

Not tested, and why: the fallback participant (if the person who submitted the selected revision is no longer active,
another active quoting person of that supplier) cannot be reached with the demo cast, which has one quoting person per
supplier; only "The supplier has no active person on this case" is tested. The T11 table check allows the existing
column `users.sort_order` (the word "order" there is the sort order of the sign-in list).

**Not run yet:** anything of m4 on Windows (the owner's yes of 7 Dec 2026 came without a reported try).

## m3 (on `main`)

Date of the m3 runs: **7 December 2026**, same place (cloud session, Linux, Node.js v22, PostgreSQL 16).

| File | Test (design review part 5; job file m3 "Output") | Tests | PGlite (`npm test`) | PostgreSQL 16 (`npm run test:pg`) |
|---|---|---|---|---|
| `acceptance/m3-t7-gap.test.ts` | **T7** a blank is a gap, never zero; no total with a gap; exact totals 49870.20 and 49790.30; no ranking words or keys; columns in letter order | 22 | 22 passed | 22 passed |
| `acceptance/m3-t9-correction-loop.test.ts` | **T9** correction loop (the JARVIS revision comparison of T9 is m5: not built, no test) | 32 | 32 passed | 32 passed |
| `acceptance/m3-t18-stale-snapshot.test.ts` | **T18** (m3 part) snapshot S-1, same set saved once, stale after revise / withdraw / revoke / expiry, immutable | 20 | 20 passed | 20 passed |
| `acceptance/m3-t24-blocked-reasons.test.ts` | **T24** (m3 part) each refusal of a correction with its text, and the matching "Selectable" text | 14 | 14 passed | 14 passed |
| `acceptance/m3-t10-correction-window.test.ts` | **T10** (m3 rows) answer to a correction after the quote deadline, until decide-by | 17 | 17 passed | 17 passed |
| `acceptance/m3-t1-privacy.test.ts` | **T1** (m3 rows) comparison, snapshots, corrections and reasons hidden from the other supplier, outsiders and the operator (routes, direct ids, row-level security) | 63 | 63 passed | 63 passed |
| `acceptance/m3-t13-transitions.test.ts` | **T13** (m3 rows) allowed + denied per persona for the two new actions; buttons match `can{}` | 43 | 43 passed | 43 passed |
| `acceptance/m3-t14-atomicity.test.ts` | **T14** (m3 rows) injected failure in snapshot and correction | 9 | 9 passed | 9 passed |
| `acceptance/m3-extra-checks.test.ts` | Stale version, idempotency, one audit + one outbox per success, denied audit, form routes, sample story | 35 | 35 passed | 35 passed |
| `engine/m3-smoke.test.ts` | Loop and window through the engine (main session) | 2 | 2 passed | 2 passed |
| m1 and m2 files (below), rerun | everything below | 692 | 692 passed | 692 passed |
| `a11y/t21-m3-compare.spec.ts` + the two earlier T21 files | **T21** keyboard only; m3: comparison and correction form at 1440 × 900 and 390 × 844 | 7 | 7 passed (PGlite) | not run on PostgreSQL (T21 checks the screens) |
| **Total** | | **956** | **956 passed, 0 failed, 0 not run** | **949 passed, 0 failed, 7 not run (T21)** |

The m3 acceptance tests were written by the test-writer helper from `app/docs/api-contract.md` section 7 and the design
review, not from the code. Its first run: 249 of 255 passed and 6 found three real faults, all fixed and rerun:
(1) a supplier could read the outbox event "comparison reviewed" (type, time, number of quotes compared) through
row-level security and the events route: the event is now marked buyer-only (4 tests); (2) and (3) the buyer's page
called "Correction requested" and "Revised quote under review" a final state (2 tests).

m2 tests changed because m3 changes the rule they tested: the next action is `Compare and decide` (was
`Compare and decide (comes in m3)`) in `m2-t10-revision-window.test.ts` and `m2-extra-checks.test.ts`; three `can{}`
comparisons in `m2-t13-transitions.test.ts` are "contains" instead of "equals" (m3 adds two flags).

Not tested, and why: the refusal texts "There is no quote to compare" and "Decide-by passed" for a correction request
cannot be reached through the API (the state check answers first: contract 7.1); only the 409 is tested. "Decide-by
passed" for the supplier's answer is reached and tested.

**Not run yet:** anything of m3 on Windows (the owner's yes of 7 Dec 2026 came without a reported try).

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
