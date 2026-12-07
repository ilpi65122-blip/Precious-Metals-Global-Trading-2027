# Job m6 "Release check" — results

SYNTHETIC DEMO. The job file is [`instruction.md`](../../instruction.md) at the top of the repo: a draft, written by
Claude from the approved design review, started on Geo's "continue" (7 Dec 2026, H-9). The report of the check is
[`RELEASE-CHECK.md`](RELEASE-CHECK.md) in this folder.

Status: **checked in the cloud session, on the review branch `m6-release-check`, not on `main`.** Waiting for one run
of `npm run release-check` on Geo's PC and Geo's yes. "Release" means the local synthetic demo is complete as
designed; it is not a launch.

## How to run it
[`app/SETUP-WINDOWS.md`](../../app/SETUP-WINDOWS.md), section 6b. In PowerShell: `git fetch`,
`git switch m6-release-check`, `git pull`, `cd app`, `npm install`, `npm run release-check`. About 5 minutes. It can
run beside a running demo and never touches the demo database.

## Per increment: journey, permissions, data, failures, tests, rollback
- **Journey:** none new. One command runs seven steps and prints passed, FAILED or skipped for each.
- **Permissions:** none new. The live walk signs in as the demo personas on a throw-away copy of the demo.
- **Data changes:** no migration. `PMGT_DATA_DIR` (set only by the check) moves the PGlite files to a temporary
  folder, deleted at the end. With `PMGT_TEST_DATABASE_URL`, that PostgreSQL database is wiped by the tests.
- **Failure states:** any failed step ends the command with "FAILED" and exit code 1. Skipped steps are named with
  the reason (no test database given; no browser found; `--quick`).
- **Tests:** no new test file. Counts in `app/tests/RESULTS.md`.
- **Rollback:** delete nothing: `git switch main`. The command and `PMGT_DATA_DIR` are unused by the demo itself.

## What changed in the app (all small)
- New: `npm run release-check` (`app/src/cli/release-check.ts`).
- The JARVIS worker started by `npm run demo` now stops by itself when that demo is gone (m5 checker finding).
- The public page's roadmap says m1 to m5 "Built" and m6 "Now".
- Guide: section 6b; five wordings corrected to match the screens (queue card, tower columns, the greyed-out sample
  button, what rejecting a draft changes).

## What is real, simulated, assumed, untested
In full: [`RELEASE-CHECK.md`](RELEASE-CHECK.md), sections 4, 5 and 7. In short: everything of the five-step story is
database-backed and tested on PGlite and PostgreSQL 16; people, organizations, amounts, the clock, sign-in,
organization approval, notifications and JARVIS are simulated and labelled; files, exports, search, holds, disputes,
the review queue, billing and deployment are not built; nothing has been reported as run on Windows beyond two
starts; pricing, commissions, legal obligations, jurisdictions and the final roles stay open. New assumptions: A76 to
A78 in `decision-log.md`.

## Checked (7 Dec 2026, cloud session)
| Check ("Done when") | Result |
|---|---|
| `npm run release-check`, every step run (both databases, browser) | yes: 7 of 7 passed, twice (main session; checker from a fresh copy) |
| The whole story in a browser from a fresh copy, 1440 × 900 and 390 × 844, PGlite; once on PostgreSQL | yes (checker, headless Chromium) |
| Privacy and boundaries with all eight accounts | yes: no failure |
| The report names what is simulated, not built, untested | yes; the checker found every "not built" item absent from the app and every named test file present |
| Geo ran `npm run release-check` on the PC and said yes | not yet |

Checker round 1: no behaviour or privacy fault. Fixed after it: this README was missing; the report's file count;
the m6 rows in `decision-log.md` and `app/tests/RESULTS.md`; the roadmap on the public page still called m6 "Not
built yet"; five guide wordings. Noted, not changed: on a phone the ribbon is a stacked list (as since m1); a revoked
member stays on the sign-in list and is told "Your access has ended"; a hand-made post without a version number is
refused for the missing number before the permission check (nothing is written either way). The checker could not
check: anything on Windows; the "no browser found" skip; screen readers. No second checker round: the fixes are
texts, covered by a rerun of `npm run release-check`.
