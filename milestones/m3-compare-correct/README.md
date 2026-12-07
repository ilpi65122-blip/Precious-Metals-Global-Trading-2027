# Job m3 "Compare and correct" — results

SYNTHETIC DEMO. The job file is [`instruction.md`](instruction.md) in this folder: a draft, written by Claude from the
approved design review, because the job was started early. Design followed:
[`milestones/m0-demo-design/DESIGN-REVIEW.md`](../m0-demo-design/DESIGN-REVIEW.md) (v2, approved 5 Dec 2026).

Status: **built and checked in the cloud session; on the review branch `m3-compare-correct`; not on `main`.**
m3 was started on Geo's "go" of 7 Dec 2026, before the yes on m2. It sits on top of `m2-rfq-quotes`, which still waits
for Geo's try and yes. If Geo changes m2, the change is made there and this branch is rebuilt on top.
"The JARVIS comparison" in the chat was read as this step of the approved build plan (the comparison). JARVIS itself
(explanations, drafts) is m5 and is not built; the screen says "Ask JARVIS to explain comes in m5".

## How to start it
See [`app/SETUP-WINDOWS.md`](../../app/SETUP-WINDOWS.md). In short, in PowerShell: `git fetch`, `git switch m3-compare-correct`,
`git pull`, `cd app`, `npm install`, `npm run demo:reset`, `npm run demo`, open http://localhost:3027. Section 4 is the
m2 walk, section 4b the m3 walk; one try covers both.

## Per increment: journey, permissions, data, failures, tests, rollback
- **Journey:** Ana sees the quotes side by side with their gaps → marks the comparison as reviewed (snapshot S-1) → a
  supplier's change makes the review "out of date" → Ana returns a quote to its supplier with a reason → Cara sees the
  reason and answers with a new revision → Ana sees "Revised quote under review" and a total for the completed quote.
- **Permissions:** both new actions need the buyer's assignment `rfq.manage` (Ana). Suppliers get 403 on the actions and
  404 on the comparison and snapshots; everyone else 404. The supplier answers with the existing `quote.revise`.
- **Data changes:** migration `004_compare_correct`: `comparison_snapshots` and `correction_requests` (both
  append-only, with row-level security), `outbox_events.buyer_only`. Written only by `workflow.apply`.
- **Failure states** (contract 7.1, exact texts): "Replaced by r3", "Returned for correction", "Withdrawn by the
  supplier", "Quote expired", "Invitation revoked", "Supplier organization not active", "Decide-by passed"; reason
  missing or over 500 characters → 422; stale version → 409.
- **Tests:** `app/tests/RESULTS.md`: 956 on PGlite (949 + 7 browser), 949 on PostgreSQL 16, all passed.
- **Rollback:** stop the demo; `npm run migrate:down` runs the down file of 004 (or `npm run demo:reset`); do not merge
  the branch. `git switch m2-rfq-quotes` goes back to m2 alone (then `npm run demo:reset`).

## What is real, simulated, assumed, untested
- **Real (database-backed and tested):** the live comparison with gaps and exact decimal totals; immutable review
  snapshots and the "out of date" check; correction requests with a reason, once per revision; the supplier's answer
  after the quote deadline until decide-by; the two new case states; privacy of all of it between suppliers at the
  database level; audit and outbox events for each step.
- **Simulated:** every person, organization, lot and amount (currency "SYN", never market prices); time (demo clock);
  sign-in (persona switcher). No message is sent: a correction request is a database row the supplier sees on their page.
- **Assumed (new, in `decision-log.md`):** A53 to A59.
- **Not built, and said on the screens:** opening a discussion on a quote and the room (m4); JARVIS (m5), including the
  JARVIS revision comparison of test T9; notification previews; editing a published request.
- **Untested:** anything of m3 on Windows; two refusal texts that the API cannot reach (RESULTS.md); no CSRF token
  (local demo only).
- **Still open, never decided here:** pricing and any market price, commissions, legal obligations, launch
  jurisdictions, sealed bids versus "as received", the final roles of the eight workspaces and 16 JARVIS specialists.
  The comparison ranks nothing and recommends nothing.

## Differences from BLUEPRINT.md and the design review
- The job file was not written through `/write-prompt-file` with Geo (Geo was away); Claude's choices are in its
  "Claude decides" and in A53 to A59, for Geo to confirm or change.
- m2 tests changed where m3 changes the rule (next-action text, two new `can{}` flags): listed in RESULTS.md.
- Design review 4.4 lists a notification preview for `correction.requested`. Not built: the event is written; nothing
  shows or sends it.

## Checked (7 Dec 2026, cloud session)
| Check ("Done when") | Result |
|---|---|
| All m3, m2 and m1 tests pass on PGlite | yes: 949 / 949, plus 7 / 7 browser tests (T21) |
| Same suite on PostgreSQL 16 | yes: 949 / 949 (T21 not run on PostgreSQL: it tests the screens) |
| Fresh copy, `npm install`, `npm run demo`; Task 1–8 walked at 1440 × 900 and 390 × 844 | yes (checker, headless Chromium), except the guide's step 8, which named the wrong supplier for the window; the guide is corrected, the app was right |
| Direct writes to business tables outside `workflow.apply` | 0 |
| m4–m6 not built or shown as built | yes |
| Geo tried it on the PC and said yes | not yet (m2 first) |

Checker round 1: all six checks yes. Corrected in the setup guide: step 8 (Velmora's first quote expires at D2 12:00, so
the window is shown with Quillstone), the panel title "Comparison", the full button text. No second checker round: the
changes are guide text only.

PDF snapshots in `Precious-Metals-Global-Trading-2027/References/` were not used for this job.
