# Release check of the local demo (m6)

SYNTHETIC DEMO. Date: **7 December 2026**. Checked: the demo as built in m1 to m5 (`app/`), commit on the review
branch `m6-release-check`. "Release" means only: **the local synthetic demo is complete as the approved design review
describes it.** It is not a launch. Nothing is deployed; there is no real participant, price, message or payment.
Every item of `BLUEPRINT.md` chapter 10 (launch review) is open and is not touched by this check.

## 1. What ran, and where

| Check | Cloud session (Linux, Node.js v22, PostgreSQL 16) | Geo's Windows PC |
|---|---|---|
| Repo hygiene: no `.env`, database, log or `node_modules` in Git; no key-like text; `.env.example` empty | passed (every file in Git) | not run yet |
| Type check | passed | not run yet |
| All tests on PGlite | 1736 passed, 0 failed (52 files) | not run yet |
| All tests on PostgreSQL 16 | 1736 passed, 0 failed (52 files) | not run yet (needs a test database) |
| Migrations: 6 up, 6 down (no table left), 6 up again, seed | passed (PGlite); the PostgreSQL test run rebuilds the schema before every file | not run yet |
| Live walk: the real demo program + the JARVIS worker as its own process | passed on PGlite and on PostgreSQL | not run yet |
| Browser tests T21 (keyboard only, 1440 × 900 and 390 × 844) | 11 passed (headless Chromium, PGlite) | not run yet |
| The five-step story clicked through in a browser from a fresh copy, both sizes | passed on PGlite at both sizes and on PostgreSQL at 1440 × 900 (checker helper, section 6) | m5: the start was seen (7 Dec); a full walk was not reported |

All of the first seven rows are one command: `npm run release-check` (guide section 6b). It writes
`app/release-check-result.md` on the computer where it runs.

## 2. The tests of the design review (part 5.1), each with its files

All files are in `app/tests/acceptance/` unless a folder is named. Counts and dates: `app/tests/RESULTS.md`.

| Test | What it proves | Files |
|---|---|---|
| **T1** Quote privacy | A supplier sees only its own quote on every surface; outsider and unassigned member see nothing; operator sees no price | `m2-t1-privacy`, `m3-t1-privacy`, `m4-t1-not-selected`, `m5-t1-privacy` |
| **T2** Expired offers | An expired quote is final, not selectable, shown with its time | `m2-t2-expiry`, `m4-gates` |
| **T3** Revoked access | Revoked invitation, membership or room participant: next request 404; pending drafts blocked | `m2-t3-revocation`, `m4-t3-room-revocation`, `m5-t3-draft-blocked`, `t22-revocation` |
| **T4** Duplicate room | Two opens at once: one room; retry gives the same room | `m4-t4-duplicate-room` |
| T5 Isolation | Outsider and unassigned member | `t5-isolation` |
| T6 Units | Decimal weights and fineness; refused values | `m2-t6-units` |
| T7 Gap | No all-in total with a gap; no ranking | `m3-t7-gap` |
| T8 Citations | Every JARVIS line cited; out of date after a change | `m5-t8-citations` |
| T9 Correction loop | r1 kept, r2 closes the gaps; one revision comparison | `m3-t9-correction-loop`, `m5-t9-t15-worker` |
| T10 Revision window | Deadlines for revisions and corrections | `m2-t10-revision-window`, `m3-t10-correction-window` |
| T11 No trade path | No route, button or table for orders, payments, title, custody, signatures, fees | `m4-t11-no-trade-path` |
| T12 Private room | Room, thread, agenda, notes only for the two participants | `m4-t12-private-room` |
| T13 Transitions | Every action: allowed test + denied test per other role | `t13-transitions`, `m2-`, `m3-`, `m4-`, `m5-t13-transitions` |
| T14 Atomicity | An injected failure leaves nothing written | `t14-atomicity`, `m2-`, `m3-`, `m4-`, `m5-t14-atomicity` |
| T15 Worker crash | Restart gives one task, one draft | `m5-t9-t15-worker` |
| T16 Worker isolation | Token only, three routes, no database | `m5-t16-isolation` |
| T17 JARVIS paused | The whole story works by hand | `m5-t17-paused` |
| T18 Stale snapshot | A change after the review blocks opening | `m3-t18-stale-snapshot`, `m4-gates` |
| T19 Acknowledge gaps | Every open gap acknowledged, carried into the agenda (D-2) | `m4-t19-acknowledge` |
| T20 Operator | Metadata only | `m5-t20-operator` |
| T21 Accessibility | Keyboard only, labels, 390 px | `tests/a11y/` (five files, browser) |
| T22 Revocation mid-session | Takes effect on the next request | `t22-revocation` |
| T23 Currency / price basis | A different one is refused | `m2-t6-units` |
| T24 Blocked reasons | Superseded, returned, withdrawn: refused with the reason | `m3-t24-blocked-reasons`, `m4-gates` |
| T25, T26 Eligibility, invite rules | Suspended supplier; approved orgs only; one invitation; D never visible | `m2-t25-t26-eligibility` |
| Further | Versions, one-time keys, one audit + one event per step, limits, pages | the `-extra-checks`, `m4-room-open-effects`, `m5-audit-pages`, `m5-draft-rules`, `m5-explain-pause-db`, `m5-refused-posts` files; `tests/engine/` smoke tests |

## 3. The release tests of `BLUEPRINT.md` chapter 9, Phase 2

| Blueprint release test | In the demo | Not in the demo |
|---|---|---|
| "B and C reply. A sees both. B cannot see C through search, downloads, exports or notifications." | Tested for every page, API, direct link, notification preview, JARVIS and the database itself (T1, T5) | There are no downloads, exports or search in the demo, so nothing can leak through them; they are not built |
| "Race two shortlists. Exactly one room exists. Retry the winner and get the same room. Reject expired, withdrawn or superseded revisions." | Tested, also at the same moment on PostgreSQL (T4, T2, T24) | — |
| "Revoke a participant with a queued export. No data is delivered. A pending or failed file scan blocks download." | Revoking a participant: next read or post 404 (T3) | File sharing, scanning and exports are **not built** ("Later" in the design review) |
| "Apply a hold after discussion opens. Block progression. One acknowledgement cannot close the room. Check audit entries for denied and successful actions." | Audit rows for denied and successful actions are tested (extra checks, T13) | Holds, disputes, milestones and closure acknowledgements are **not built**; in the demo either participant closes the discussion with a reason |

Phase 1's "two independent reviewers" and "an organization admin cannot approve their own case": the review queue is
**not built** (organization review is mocked by the seed; design review part 6, "Later"). Phase 3's "malicious
document instructions" and "provider outage": there are no documents and no AI provider in the demo; "disable AI
independently" is covered by pause, by `PMGT_JARVIS=off` and by T17.

## 4. What is real, simulated, not built

- **Real (database-backed, tested on PGlite and PostgreSQL 16):** organizations, memberships and case assignments
  with revocation; the workflow engine (one transaction, permissions, versions, one-time keys, audit, outbox); requests,
  invitations, quotes with immutable revisions and gaps; expiry by the demo clock; comparison snapshots without ranking;
  correction requests; the gates before a discussion; one room per request with thread, agenda and private notes;
  JARVIS tasks, drafts, pause and health; privacy at the database level (row-level security) behind every read.
- **Simulated, and labelled so on the screens:** every person, organization, lot and amount (currency "SYN", never a
  market price); time (the demo clock, moved by the operator); sign-in (a persona list, no passwords); organization
  approval (seeded); JARVIS (rule-based sentences, no AI model, "SIMULATED JARVIS · rule-based · not advice");
  notifications (a preview row on a desk; nothing is sent).
- **Not built** (named "Later" in the design review, or left out and said so in a job record): file sharing and
  scanning, exports, search, room milestones and closure acknowledgements, disputes and holds, the review queue with
  two reviewers, replacing a published request ("supersede"), adding a room participant, previews other than the
  correction request, JARVIS in the room, 14 of the 16 specialists, a real AI model, memberships and billing,
  passwords, CSRF tokens (local demo only), deployment.
- **There is no** table, route or button for orders, payments, title, custody, signatures or fees (T11).

## 5. Untested or unverified

- On Windows: nothing of the tests has been reported as run. m1's start (5 Dec) and m5's start (7 Dec) were seen.
  `npm run release-check` is written for Windows but has only run on Linux: the Edge or Chrome lookup, stopping the
  demo program from the check, and the worker as a child process on Windows are unverified until it runs there.
- Screen readers; browsers other than Chromium; more than one request at a time under load.
- The fallback room participant and a draft blocked by the supplier's own admin (the demo cast cannot reach them;
  `app/tests/RESULTS.md`).
- The PDF snapshots in `Precious-Metals-Global-Trading-2027/References/` were last compared with `BLUEPRINT.md` on
  4 Dec 2026 (same text); the source folder was not changed by any job.

## 6. The checker's round

From a fresh copy, headless Chromium: `npm run release-check` passed with all seven steps (and with `--quick`), left
no program behind and did not touch the demo database; the whole five-step story (guide sections 4, 4b, 4c, 4d) worked
on PGlite at 1440 × 900 and 390 × 844 and on PostgreSQL at 1440 × 900; no privacy or boundary failure with any of the
eight accounts; a hard stop of the demo stops the worker within 10 seconds. Its findings were in the records and guide
wordings, all fixed: `README.md` in this folder ("Checked").

## 7. Open, and not decided by this check

Geo decides; nothing here decides or assumes them: pricing and any market price; commissions and fees; legal
obligations, including any effect of "Open discussion" or of closing one; launch jurisdictions; sealed bids versus
"as received"; operator visibility beyond metadata; the final roles of the eight workspaces and the 16 JARVIS
specialists; every item of `BLUEPRINT.md` chapter 10 (operating entity, KYB/KYC/AML and sanctions, privacy, provenance
and logistics, custody and client money, pricing evidence and tax, security sign-off, go or no-go for a pilot).
Claude's own choices that Geo has not commented on: A53 to A75 in `decision-log.md`.

**Result of the check for the local synthetic demo: no failure found in the cloud session. The run on Geo's PC and
Geo's yes are still open.**
