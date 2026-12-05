# Job m2 "Requests and quotes" — results

SYNTHETIC DEMO. The prompt file for this job is [`instruction.md`](../../instruction.md) at the top of the repo until the
owner's yes; then it moves here with "Result" and "What was decided" filled in. Design followed:
[`milestones/m0-demo-design/DESIGN-REVIEW.md`](../m0-demo-design/DESIGN-REVIEW.md) (v2, approved 5 Dec 2026).

Status: **built and checked in the cloud session; on the review branch `m2-rfq-quotes`; not on `main`.** Waiting for
Geo's try on the Windows PC and the yes.

## How to start it
See [`app/SETUP-WINDOWS.md`](../../app/SETUP-WINDOWS.md). In short, in PowerShell: `git fetch`, `git switch m2-rfq-quotes`,
`git pull`, `cd app`, `npm install`, `npm run demo:reset`, `npm run demo`, open http://localhost:3027.

## Per increment: journey, permissions, data, failures, tests, rollback
- **Journey:** Ana opens a case, writes the request (lot, delivery, deadlines), ticks suppliers, saves, previews, publishes →
  Ben and Cara each see only their own invitation, quote, revise or withdraw → Ana reads each quote with its gaps, may
  invite one more supplier, revoke an invitation or cancel the request → Priya moves the clock (quotes and the request
  expire), suspends or reinstates an organization, loads the sample story, resets. (Instruction "Task" 1–10.)
- **Permissions:** buyer assignment `case.view, case.cancel, rfq.manage`; supplier assignment `case.view, quote.submit`
  (given at publish to each active member of the invited organization who holds `quote.submit`); platform grants
  `demo.control` and `org.status` (Priya). Deny by default; hidden is 404. `app/docs/api-contract.md` 6.2.
- **Data changes:** migration `003_rfq_quotes`: `rfqs`, `rfq_draft_invitees`, `invitations`, `quotes`,
  `quote_revisions`, `gaps`, their constraints, triggers and row-level security; `outbox_events.supplier_org_id`; views
  `supplier_cases`, `org_metadata`. Written only by `workflow.apply`. `app/docs/data-model.md`.
- **Failure states:** gates with their exact texts (contract 6.3): "Supplier organization not active", "Quote deadline
  passed", "Quote expired", "Price basis differs from request" (422); stale version 409; blank freight, insurance or tax is
  not a failure but a gap ("GAP · not stated", never zero).
- **Tests:** `app/tests/RESULTS.md`: 697 on PGlite (692 + 5 browser), 692 on PostgreSQL 16, all passed.
- **Rollback:** stop the demo; `npm run migrate:down` runs the down file of 003 (or delete `app/.pglite`, or drop the
  PostgreSQL database); do not merge the branch, or revert its commits. The demo database can always be reset.

## What is real, simulated, assumed, untested
- **Real (database-backed and tested):** request draft and publish, invitations, supplier assignments, private quotes,
  immutable revisions, gap rows, the revision window, invitation revocation, quote withdrawal, expiry of quotes and
  requests by the demo clock, organization suspend and reinstate, privacy between suppliers at the database level
  (row-level security), server arithmetic in decimals (no floats), audit and outbox events for every step.
- **Simulated:** every person, organization, lot and amount (currency "SYN"; figures of the design review 3.2, never
  market prices); time (the demo clock; days are "D0", "D1"); sign-in (a persona switcher); the sample story (played by
  the synthetic people through the engine, marked `demo.sample`). No email or notification is sent: the event catalogue's
  previews are not built, and the screens say so.
- **Assumed (new, in `decision-log.md`):** A39 to A52.
- **Not built in m2, and said on the screens:** side-by-side comparison, correction requests and "Revised quote under
  review" (m3); the discussion room (m4); JARVIS (m5); editing or superseding a published request; notification previews;
  search.
- **Untested:** anything of m2 on Windows; PostgreSQL on Windows; "Decide-by passed" (unreachable before m3); no CSRF
  token (local demo only); the display font Bahnschrift on Windows.
- **Still open, never decided here:** pricing and any market price, commissions, legal obligations, launch jurisdictions,
  sealed bids versus "as received" (the demo shows quotes as received, as the approved sketch does), the final roles of
  the eight workspaces and 16 JARVIS specialists.

## Differences from BLUEPRINT.md and the design review
- Design review 4.2 lets a material change supersede a published request (`rfq.superseded`). Not built in m2: a
  published request is read-only, and the page says so.
- Design review 4.4 lists notification previews for `rfq.published` and the quote events. Not built in m2: the outbox
  events are written; nothing shows or sends them.
- The instruction (T2) says the ribbon shows "Validity ended at …". The ribbon keeps its seven fixed fields; the text is
  on the supplier's block (buyer) and on the supplier's own page.
- Design review 4.3 lists Priya's grants as `tower.view` and `jarvis.pause`; m2 adds `org.status` (A41), after m1's `demo.control`.

## Checked (5 Dec 2026, cloud session)
| Check ("Done when") | Result |
|---|---|
| All m2 tests and all m1 tests pass on PGlite | yes: 692 / 692, plus 5 / 5 browser tests (T21) |
| Same suite on PostgreSQL 16 | yes: 692 / 692 (T21 not run on PostgreSQL: it tests the screens) |
| `npm install` and `npm run demo` from a fresh copy; Task 1–10 walked at 1440 × 900 and 390 × 844 | yes (checker, headless Chromium; the built-in browser pane cannot reach a cloud session's localhost) |
| Direct writes to business tables outside `workflow.apply` | 0 (the sample loader writes one audit row for itself; each story step goes through the engine) |
| m3–m6 not built or shown as built | yes |
| Geo tried it on the PC and said yes | not yet |

Checker round 1: all six checks yes, with small points. Fixed: start banner said "m1"; revision history had no "SYN" (now a caption above it, the lines keep the sketch's wording);
setup step 0 order; the contract's check order for a stale version. Left open (noted for a later job): the sticky header is
tall on the phone and at 200 % zoom (m1 layout); cards fade in on scroll (off under reduced motion); the per-step
"sample" mark is in the database, not on a screen.

PDF snapshots in `Precious-Metals-Global-Trading-2027/References/` were not used for this job (the instruction says ignore them).
