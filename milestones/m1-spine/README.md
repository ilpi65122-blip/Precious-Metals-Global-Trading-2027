# Job m1 "Spine" — results

SYNTHETIC DEMO. The prompt file for this job, with "Result" and "What was decided": [`instruction.md`](instruction.md). Design followed:
[`milestones/m0-demo-design/DESIGN-REVIEW.md`](../m0-demo-design/DESIGN-REVIEW.md) (v2, approved 5 Dec 2026).

Status: **finished.** Tried once on Geo's Windows PC on 5 Dec 2026 (it opened, on port 3001 because the Diesel demo holds 3000)
and approved after the redesign ("Save m1 with the new look to main", 21:07). Saved to `main`.

## How to start it
See [`app/SETUP-WINDOWS.md`](../../app/SETUP-WINDOWS.md). In short, in PowerShell:
`git switch main`, `git pull`, `cd app`, `npm install`, `npm run demo`, open http://localhost:3027 (moved from 3000, which the Diesel demo uses on the PC).

## Per increment: journey, permissions, data, failures, tests, rollback
- **Journey:** public page → sign in as a synthetic person → Ana opens and cancels cases → Ben, Bo, Dev see "No cases" →
  Bea revokes Ben → Priya sees metadata, moves the clock, resets. (Instruction "Task" 1–8.)
- **Permissions:** membership permissions `rfq.create` (Ana), `members.revoke` (Bea); case assignment `case.view`,
  `case.cancel` (buyer); platform grants `tower.view`, `demo.control` (Priya). Deny by default. `app/docs/api-contract.md` 1, 2.1.
- **Data changes:** cases, case_assignments, case_counters, memberships, demo_clock, audit_events, outbox_events,
  idempotency_keys — written only by `workflow.apply` (`app/src/engine/`). `app/docs/data-model.md`.
- **Failure states:** hidden → 404; visible but not permitted → 403; stale version / wrong state / reused key → 409;
  bad input → 422; unexpected error → 500 and nothing written. Revoked person: pages → sign-in with "Your access has ended.", case and API → 404.
- **Tests:** `app/tests/RESULTS.md` (199 on PGlite, 196 on PostgreSQL 16, all passed).
- **Rollback:** stop the demo, delete `app/.pglite` (or drop the PostgreSQL database; `npm run migrate:down` runs the
  down files), and revert the commit / do not merge the branch.

## Checked (5 Dec 2026, cloud session)
| Check ("Done when") | Result |
|---|---|
| T5, T13, T14, T21, T22 and the extra checks written and passing on PGlite | yes: 199 / 199 |
| Same suite on PostgreSQL | yes: 196 / 196 (T21 not run on PostgreSQL: it tests the screens) |
| `npm install` and `npm run demo` from a fresh copy; Task 1–8 walked at 1440 × 900 and 390 × 844 | yes (checker, headless Chromium; the built-in browser pane cannot reach a cloud session's localhost) |
| Direct writes to business tables outside `workflow.apply` | 0 (static scan test + checker; seed and migrations excepted) |
| m2–m6 not built or shown as built | yes |
| Geo tried it on the PC and said yes | yes, 5 Dec 2026 (started on port 3001; the step-by-step walk was not reported) |

Checker round 1 found one setup problem: a second `npm run demo` while one was running opened the PGlite folder twice and
could damage it. Fixed: the demo now checks the port first and holds a lock on `app/.pglite`; a second start stops with a clear
message. Round 1 minor points fixed: refused `/org` and refused sign-in are now audited as denied; spacing in boxed sections.

## What is real, simulated, assumed, untested
- **Real (database-backed and tested):** identity and memberships, case open/cancel, revocation, demo clock, audit
  (append-only), outbox, idempotency, row-level security, operator metadata views, the reset.
- **Simulated or placeholder:** sign-in is a persona switcher (no passwords); "Request access" sends nothing; public page
  sections are placeholders with no legal conclusions; JARVIS lines say "not built yet (m5)"; Rui and Rhea see a placeholder.
- **Assumed (new, in `decision-log.md`):** A20–A35 (Bea Admin, `case.open`, `case.cancel`, `demo.control`, Rui/Rhea
  placeholder, status codes, revocation of assignments, and the others).
- **Untested:** on Windows only the start was confirmed (`npm install`, `npm run demo` on port 3001); the tests were not run there; PostgreSQL on Windows; revocation of a person's case assignments is
  built but cannot be seen until suppliers are assigned in m2; no CSRF token (local demo only).
- **Still open, never decided here:** pricing and any market price, commissions, legal obligations (including any effect of
  "Open discussion"), launch jurisdictions, final roles of the eight workspaces and 16 JARVIS specialists.

## Differences from BLUEPRINT.md (the design review wins for the demo)
- `BLUEPRINT.md` ch. 9 Phase 1 names "review states" and "an organization admin cannot approve their own case"; the review queue
  is later in the design review (part 6), so m1 has only the Rui/Rhea placeholder.
- `BLUEPRINT.md` ch. 6 asks for UUID keys; case ids are readable `PMGT-2027-NNN` (design review 4.3).
- Design review 4.3 lists Priya's grants as `tower.view` and `jarvis.pause`; m1 adds `demo.control` (instruction, A23).

PDF snapshots in `Precious-Metals-Global-Trading-2027/References/` were not used for this job (instruction says ignore them).
