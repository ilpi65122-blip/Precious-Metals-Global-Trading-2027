# Job m4 "Open discussion and room" — results

SYNTHETIC DEMO. The job file is [`instruction.md`](../../instruction.md) at the top of the repo, on this branch only: a
draft, written by Claude from the approved design review, because the job was started on Geo's "continue working"
(7 Dec 2026). Design followed: [`milestones/m0-demo-design/DESIGN-REVIEW.md`](../m0-demo-design/DESIGN-REVIEW.md)
(v2, approved 5 Dec 2026), decisions D-1 (one room per request) and D-2 (gaps acknowledged and carried into the agenda).

Status: **built and checked in the cloud session, on the review branch `m4-discussion-room`. Not on `main`: waiting for
Geo's try and yes.**

## How to start it
See [`app/SETUP-WINDOWS.md`](../../app/SETUP-WINDOWS.md). In short, in PowerShell: `git fetch`,
`git switch m4-discussion-room`, `git pull`, `cd app`, `npm install`, `npm run demo:reset`, `npm run demo`, open
http://localhost:3027. Section 4c is the m4 walk.

## Per increment: journey, permissions, data, failures, tests, rollback
- **Journey:** Ana marks the comparison as reviewed → "Open discussion with …" → a confirmation page checks the gates
  again and asks one tick per open gap → the room opens with Ana and the supplier's person; the gaps are agenda items →
  both post messages, add and resolve agenda items, keep private notes → either closes the discussion with a reason.
  The other supplier reads "Not selected" and nothing else.
- **Permissions:** `room.open` needs the buyer's assignment `rfq.manage` (Ana). The six room actions need an active
  participant of that room; revoking a participant also needs `rfq.manage`. Everyone else gets 404 on the room, by
  page, API and in the database (row-level security). Private notes: the writer's organization only.
- **Data changes:** migration `005_discussion_room`: `rooms` (one per case, request and quote), `room_participants`,
  `room_agenda_items`, `room_messages`, `room_notes` (append-only), `outbox_events.room_id` and `private_org_id`.
  Written only by `workflow.apply`. Opening sets the quote `selected`, other live quotes `not_selected`, the open gaps
  `acknowledged_into_room`, the invitations and the request closed, the case "Discussion open".
- **Failure states** (contract 8.1, exact texts): "Another quote is already selected", "A quote changed since you
  reviewed it", "Acknowledge 1 open gap to continue", "Replaced by r3", "Returned for correction", "Withdrawn by the
  supplier", "Validity ended at D2 12:00", "Invitation revoked", "Supplier organization not active", "Decide-by
  passed", "The supplier has no active person on this case"; missing or too long text → 422; closed room → 409.
- **Tests:** `app/tests/RESULTS.md`: 1245 on PGlite (1236 + 9 browser), 1236 on PostgreSQL 16, all passed.
- **Rollback:** stop the demo; `git switch main`, then `npm run demo:reset`. On a database to keep:
  `npm run migrate:down` runs the down file of 005. Do not merge the branch.

## What is real, simulated, assumed, untested
- **Real (database-backed and tested):** one room per request; the gates before opening; gap acknowledgement into the
  agenda; thread, agenda, private notes; revoking a participant; closing with a reason; privacy of all of it at the
  database level; one audit row and one event per step, without the texts.
- **Simulated:** every person, organization, lot and amount (currency "SYN", never market prices); time (demo clock);
  sign-in (persona switcher). No message is sent anywhere: a room message is a database row the two participants see.
- **Assumed (new, in `decision-log.md`):** A60 to A67.
- **Not built, and said on the screens:** JARVIS (m5), including room summaries; the release check (m6); notification
  previews; adding a participant; closure acknowledgements; editing a published request.
- **Untested:** anything of m4 on Windows; the fallback participant (RESULTS.md); screen readers; no CSRF token
  (local demo only).
- **Still open, never decided here:** pricing and any market price, commissions, legal obligations (including any
  effect of "Open discussion" or of closing a discussion), launch jurisdictions, sealed bids versus "as received", the
  final roles of the eight workspaces and 16 JARVIS specialists. There is no table, route or button for orders,
  payments, title, custody, signatures or fees.

## Differences from BLUEPRINT.md and the design review
- The job file was not written through `/write-prompt-file` with Geo (Geo was away); Claude's choices are in its
  "Claude decides" and in A60 to A67, for Geo to confirm or change.
- When something on the case changed after the confirmation page was loaded, the form first answers the general "This
  changed since you loaded it. Reload and try again."; the exact reason is on the comparison below it.
- The tick boxes are required fields, so in a browser the missing tick is asked for by the browser itself; the text
  "Acknowledge 1 open gap to continue" appears only for a form posted without it.
- On a phone the ribbon is a stacked list (same words and order, without the " · " marks), as in m1 to m3.
- The selected supplier's room shows no version number (the supplier's ribbon counts its own invitation version).
- Design review 4.4 lists notification previews for room events. Not built: the events are written; nothing shows or
  sends them.

## Checked (7 Dec 2026, cloud session)
| Check ("Done when") | Result |
|---|---|
| All m4 and m1 to m3 tests pass on PGlite | yes: 1236 / 1236, plus 9 / 9 browser tests (T21) |
| Same suite on PostgreSQL 16 | yes: 1236 / 1236 (T21 not run on PostgreSQL: it tests the screens) |
| Fresh copy, `npm install`, `npm run demo`; Task 1–8 walked at 1440 × 900 and 390 × 844 | yes (checker, headless Chromium), with the findings below |
| Privacy (room 404 for Ben, Bo, Bea, Dev, Priya; no foreign note, snapshot, name or price) | yes |
| No control, route or table for orders, payments, acceptance, signatures, custody, title, fees | yes |
| m5 and m6 not built or shown as built | yes (the public roadmap now says "Not built yet" for both) |
| Geo tried it on the PC and said yes | **not yet** |

Checker round 1: no privacy or boundary failure. Fixed after it: jump links on a phone landed under the header; a
person whose own organization ended their membership was still listed as an active participant and named in the ribbon
(now "access ended by their organization", not named); roadmap labels for m5 and m6; the raw status "closed_selected"
on Ana's page (now "closed · one quote selected for discussion"); two version numbers on the supplier's room; guide
wording for step 2 and for the suspended organization. Not changed, listed above under "Differences": the general
"changed since you loaded it" answer, the stacked phone ribbon. No second checker round: the fixes are covered by a new
test, the reruns of all three suites and a phone check of the jump links by the main session.

PDF snapshots in `Precious-Metals-Global-Trading-2027/References/` were not used for this job.
