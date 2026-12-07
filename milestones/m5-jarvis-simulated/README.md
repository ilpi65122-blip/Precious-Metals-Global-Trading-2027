# Job m5 "JARVIS (simulated)" — results

SYNTHETIC DEMO. The job file is [`instruction.md`](instruction.md) in this folder: a draft, written by
Claude from the approved design review, because the job was started on Geo's "yes go work" (7 Dec 2026, after the m4
report that named m5 as the next step). Design followed:
[`milestones/m0-demo-design/DESIGN-REVIEW.md`](../m0-demo-design/DESIGN-REVIEW.md) (v2, approved 5 Dec 2026), 3.4 step
4, part 4 (JARVIS rows) and part 5 row m5; `BLUEPRINT.md` chapter 7.

Status: **finished and on `main`** (owner's "yesw" on 7 Dec 2026, H-8). The owner started the demo on the Windows PC;
a full walk was not reported.

## How to start it
See [`app/SETUP-WINDOWS.md`](../../app/SETUP-WINDOWS.md). In short, in PowerShell: `git switch main`, `git pull`, `cd app`, `npm install`, `npm run demo:reset`, `npm run demo`, open
http://localhost:3027. Section 4d is the m5 walk. `npm run demo` starts JARVIS as a second program.

## Per increment: journey, permissions, data, failures, tests, rollback
- **Journey:** Ana marks the comparison as reviewed → "Ask JARVIS to explain S-1" → the worker reads the event over
  HTTP and posts cited lines → Ana reads the explanation and, where a quote has gaps, a draft correction request
  addressed to the supplier's person → Ana edits, approves (the m3 correction is requested in the same step) or
  rejects. Unasked, JARVIS writes only: a completeness check for a supplier's own revision, a revision comparison for
  the buyer, a deadline note. Priya can pause and resume JARVIS; everything else works by hand meanwhile.
- **Permissions:** asking, approving and rejecting need the buyer's assignment `rfq.manage` (Ana) and are the buyer's
  only. A draft is readable by its reviewer only; a task by the person it was written for, while that person still
  sees the case. Pause and resume need the operator's `jarvis.pause` (Priya), who sees counts and never a JARVIS text.
  The worker has a service token that opens only `/jarvis-api` (three routes); it has no database access and no
  session. The server builds what the worker may read for each event, decides who a task is for, and refuses a line
  without a citation, with a citation it was not given, or with a ranking or advice word.
- **Data changes:** migration `006_jarvis`: `service_tokens` (hash only), `jarvis_state`, `jarvis_event_acks`,
  `jarvis_requests`, `jarvis_tasks` (append-only), `jarvis_drafts` (decided once, by the reviewer),
  `notification_previews` (append-only), the view `jarvis_health`. Written only by `workflow.apply` and the three
  service routes. Approving a draft writes the m3 correction request and its preview in one transaction.
- **Failure states** (contract section 9, exact texts): "Mark the comparison as reviewed first", "Already asked for
  this review", "JARVIS is already paused", "JARVIS is not paused", "Draft blocked: the person it was written to no
  longer has access. Nothing was requested.", a draft on a quote that changed is "superseded" and cannot be approved;
  worker: 401 without the token, 422 for a refused post (counted on the tower), 409 for an event already answered.
  JARVIS paused or not running: the ask waits and is answered later; nothing else is held up.
- **Tests:** `app/tests/RESULTS.md`: 1,736 on PGlite and on PostgreSQL 16, 11 browser tests, all passed.
- **Rollback:** stop the demo; `npm run migrate:down` runs the down file of 006 (or `git switch main` and
  `npm run demo:reset`). Start without JARVIS: `PMGT_JARVIS=off`.

## What is real, simulated, assumed, untested
- **Real (database-backed and tested):** the ask, the tasks and their citations, the drafts and their one-time
  decision, the correction that an approval requests, the notification preview row, pause and resume, the health
  counts, the worker's isolation (separate process, token, three routes), privacy of all of it at the database level
  (row-level security), one audit row and one event per step, without the texts.
- **Simulated:** JARVIS itself: rule-based sentences from facts the server hands over. No AI model, no paid service,
  no learning; labelled "SIMULATED JARVIS · rule-based · not advice" on every panel. Every person, organization, lot
  and amount (currency "SYN", never market prices); time (demo clock); sign-in (persona switcher). A notification
  preview is a row on the screen: nothing is sent to anyone.
- **Assumed (new, in `decision-log.md`):** A68 to A75.
- **Not built, and said on the screens:** the release check (m6); the other 14 JARVIS specialists; JARVIS in the
  discussion room (summaries); notification previews other than the correction request; adding a room participant;
  editing a published request.
- **Untested:** anything of m5 on Windows (PowerShell, the worker as a child process there, closing the window); the
  demo itself running on PostgreSQL (the tests do); screen readers; no CSRF token (local demo only). T3's "pending
  drafts → blocked" is tested through suspending the supplier's organization and revoking the invitation; a member
  revoked by the supplier's own admin could not be tested for Velmora (C), which has no admin persona. No second
  buyer persona exists, so "another buyer cannot decide my draft" is tested at the database level only.
- **Still open, never decided here:** pricing and any market price, commissions, legal obligations, launch
  jurisdictions, sealed bids versus "as received", the final roles of the eight workspaces and 16 JARVIS specialists
  (02 and 04 are simulated as the design review planned; their roles stay proposals). There is no table, route or
  button for orders, payments, title, custody, signatures or fees.

## Differences from BLUEPRINT.md and the design review
- The job file was not written through `/write-prompt-file` with Geo (Geo was away); Claude's choices are in its
  "Claude decides" and in A68 to A75, for Geo to confirm or change.
- Design review 4.2 gives a JARVIS task the states `open → done | dismissed`. Built instead: a task is written once
  and its status is computed ("current", "out of date", "closed"); a draft is pending, approved, rejected or blocked,
  and shown as "superseded" when its quote changed. Nothing can be dismissed.
- The tower says "refused posts" where the design sketch says "delivery failures": nothing is delivered in the demo,
  so the only failure that exists is a post the server refused.
- The desk's queue line counts explanations, revision comparisons and pending drafts; the deadline note is shown on
  the case but not counted.
- Design review 4.4 lists previews for many events; only the correction request has one.
- On a phone the ribbon is a stacked list, as in m1 to m4.

## Checked (7 Dec 2026, cloud session)
| Check ("Done when") | Result |
|---|---|
| All m5 and m1 to m4 tests pass on PGlite | yes: 1,736 / 1,736, plus 11 / 11 browser tests (T21) |
| Same suite on PostgreSQL 16 | yes: 1,736 / 1,736 (T21 not run on PostgreSQL: it tests the screens) |
| Fresh copy, `npm install`, `npm run demo`; Task 1–8 walked at 1440 × 900 and 390 × 844, worker as its own process | yes (checker, headless Chromium) |
| Worker isolation (no database access; 401 without the token; the token opens nothing else) | yes |
| Privacy (no explanation, draft or foreign fact for Cara, Ben, Bo, Bea, Dev; counts only for Priya) | yes |
| No ranking or advice word; every line cited; banner on every panel | yes |
| Paused or not running: the manual path works, the ask waits and is answered after resume | yes |
| No control, route or table for orders, payments, acceptance, signatures, custody, title, fees; m6 not built | yes |
| Geo tried it on the PC and said yes | yes said on 7 Dec 2026; started on the PC (empty start seen), full walk not reported |

Checker round 1: all nine checks passed; no privacy or boundary failure. Fixed after it: the stale sentence
"notification previews are not built in m2" on two m2 screens; the guide's wording of the worker's start line and of
the deadline note; the draft box is one row taller. Not changed, listed above: the queue line does not count the
deadline note; the stacked phone ribbon. Known and left: if the demo is killed hard (not Ctrl+C) the worker keeps
running until it is stopped too; it then only gets 401 from a new demo, because the token is new at each start. No
second checker round: the fixes are texts, covered by a rerun of the full suite.

PDF snapshots in `Precious-Metals-Global-Trading-2027/References/` were not used for this job.
