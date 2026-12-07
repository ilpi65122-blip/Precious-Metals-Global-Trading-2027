> **Finished job** (7 December 2026). m4 "Open discussion and room" was approved by the owner ("yes go work", 7 Dec) and saved to `main`. No try on the owner's Windows PC was reported.

# Instruction: Job m4, "Open discussion and room" (a build: the fourth code job of the local demo)

> **Draft job file, on the review branch only.** Geo said "continue working" on 7 Dec 2026 (13:46 Amsterdam), after
> approving m2 and m3. This file was written directly by Claude from the approved design review, not through the
> `/write-prompt-file` questions (Geo was away); the choices are under "Claude decides" for Geo to confirm or change.
> It is not on `main`: it goes there with the job, after Geo's yes.

Read this file first. Follow CLAUDE.md for who does what, and `Precious-Metals-Global-Trading-2027/CLAUDE.md` for the
project's working instructions. Everything in `milestones/m2-rfq-quotes/instruction.md` still applies unless this file
says otherwise ("Working means", "Design", "Light or dark", "Not allowed yet", "Agents" are the same and are not repeated).

## Task
Build step 5 of the demo story on top of m3: the buyer opens **one private discussion room** with one supplier, and the
two discuss there. Build plan row "m4 Open discussion and room" of the approved design review
(`milestones/m0-demo-design/DESIGN-REVIEW.md`, part 5), which covers `BLUEPRINT.md`, chapter 9, Phase 1.
Opening a discussion does **not** accept a quote, sign, order or move funds, and no button, route or table for those
exists (G-Boundary). Its legal effect stays open.

At the end, on my Windows PC, I can do this (after loading the sample story):
1. As Ana, on the comparison: before a review each column says "To open a discussion with … mark this comparison as
   reviewed first." After "Mark this comparison as reviewed", each selectable column has
   **Open discussion with Velmora Metals (C) …**.
2. Click it: the confirmation page "Open discussion with Velmora Metals (C)?" shows "Snapshot S-1 · checked just now:
   current, valid, 3 gaps to acknowledge", what opening does and does not do, and a tick box per gap. Without all three
   ticks nothing opens (the browser asks for the missing tick; a form posted without it: "Acknowledge 1 open gap to
   continue").
3. Tick all three and click **Open discussion as Ardent Vale Bullion (A)**: the room opens. Ribbon:
   `PMGT-2027-001 · Discussion open · Ana (A) and Cara (C) · Discuss; close with a reason · — · v7 · gaps 0`.
   The three gaps are agenda items ("Freight not stated in r1 (acknowledged gap)" …).
4. In the room, as Ana: post a message, add an agenda item, save a private note.
5. As Cara: the case reads `Discussion open · Ana (buyer) and Cara (you)`; "Go to the room" opens the same room with
   the thread and agenda, **without** Ana's private note and without any snapshot; she answers, marks an agenda item
   resolved, saves her own note.
6. As Ben: `PMGT-2027-001 · Not selected · — · none`, "Closed by the buyer · Not selected. You are not told who was
   selected, or at what price." The room address answers "Not found". Bo, Bea, Dev and Priya: "Not found"; Priya's
   tower shows status and "Ana (A) and Cara (C)" only.
7. As Ana: a second discussion is impossible ("Another quote is already selected"); she can revoke Cara as participant
   with a reason (Cara's next read or post of the room: "Not found").
8. Either participant closes the discussion with a reason: the case is "Closed", the room read-only.

## Sources
As in the m2 job file, plus for m4: design review 3.3 (gates G-Eligibility, G-Window, G-Validity, G-Current,
G-Freshness, G-Acknowledge, G-Uniqueness, G-Boundary and their texts), 3.4 (sketches "Step 5: open discussion (with gate
checks)" and the room; "After the room opens, Ben's ribbon reads …"), 4.1 (rows "Open discussion", "Room thread",
"Private notes", "Revoke invitation or participant"), 4.2 ("Discussion open"; quote `selected` / `not_selected`; gap
`acknowledged_into_room`; room), 4.3 ("One room per RFQ"; the "Open discussion" transaction), 4.4 (`room.opened`,
`quote.not_selected`, `gap.acknowledged`, `room.*`, `participant.revoked`), part 5 (row m4; tests T4, T11, T12, T19, T3
room part, T18 and T24 `room.open` parts, T2 `room.open` part), decisions D-1 and D-2. The code to build on: `app/` on `main`.

## Start from
`main` (949 + 7 tests green). All of m1 to m3 keeps working; change an earlier test only where m4 changes the rule it
tests, and say so.

## Output
- Migration `005_discussion_room` (up and down): `rooms` (`rfq_id UNIQUE`; the selected revision immutable),
  `room_participants` (people, not organizations), `room_agenda_items`, `room_messages`, `room_notes`, their triggers and
  row-level security (participants only; notes own organization only), `outbox_events.room_id` and `private_org_id`.
- Engine actions in the transition table: `room.open`, `room.message.post`, `room.agenda.add`, `room.agenda.resolve`,
  `room.note.add`, `room.participant.revoke`, `room.close`.
- Gates with exact texts on `room.open`: "Invitation revoked", "Supplier organization not active", "Decide-by passed",
  "Replaced by r2" (real number), "Returned for correction", "Withdrawn by the supplier", "Validity ended at D2 12:00",
  "A quote changed since you reviewed it", "Another quote is already selected", "Acknowledge 1 open gap to continue" (422).
- Screens: the open-discussion links and the confirmation page; the room; the supplier's "Go to the room" and "Not selected".
- Updated `app/docs/api-contract.md` (section 8) and `app/docs/data-model.md` before the test writer;
  `app/SETUP-WINDOWS.md` (review branch `m4-discussion-room`); `app/tests/RESULTS.md`; `decision-log.md`;
  `milestones/m4-discussion-room/README.md`.
- Tests: **T4** (duplicate room: race on PostgreSQL, same key same room, same key other payload 409, one row),
  **T11** (no trade path: no route, button or table for orders, payments, title, custody, signatures, fees),
  **T12** (private notes; participant-only room), **T19** (C r1 needs all three gaps acknowledged; they become agenda
  items), **T3 room part** ((c) revoked participant → 404; (d) another member and the organization admin → 404),
  the `room.open` parts of **T2** (expired quote → 409, no room), **T18** (stale snapshot → 409) and **T24** (superseded,
  returned, withdrawn → 409 with the reason), **T1** rows (Ben never sees the room, the winner or a price; operator
  metadata only), **T13** and **T14** rows for the seven actions, **T21** for the confirmation page and the room.

## Done when
As in the m2 job file, with the tests above, "Task" steps 1 to 8 walked at 1440 × 900 and 390 × 844, and m5 and m6 not
built. I tried it once on my PC and gave my yes.

## Claude decides (listed for Geo)
- A discussion can be opened only from a **current review**: Ana marks the comparison as reviewed, then confirms on a
  separate page. If any quote changed in between, it is refused ("A quote changed since you reviewed it").
- Participants are two people: Ana, and the supplier's person who submitted the selected revision. Ana can revoke the
  supplier's participant; adding a participant is not built.
- Room actions carry no version check (two people write at once); the forms carry a one-time key so a double click
  posts once. Each action still raises the case version by one.
- Either participant closes the discussion alone, with a reason (closure acknowledgements are "later" in the design).
- A revoked participant loses the room only; the person still sees their own quote on the case page.
- On a phone the room's parts stack, with jump links (Thread, Agenda, Private notes, Selected quote) instead of tabs.
- Notification previews ("Discussion opened", "Not selected", "New message") are not built; the events are written.
- Never: pricing, commissions, legal obligations (including any effect of "Open discussion"), jurisdictions, sealed bids
  versus as received, the final roles of the eight workspaces and 16 JARVIS specialists.

## Result
- `app/`: m4 on top of m3: migration `005_discussion_room` (`rooms`, `room_participants`, `room_agenda_items`,
  `room_messages`, `room_notes`, `outbox_events.room_id` and `private_org_id`), `room.open` with its gates and the
  confirmation page, the room (thread, agenda, private notes, revoke participant, close with a reason), the states
  "Discussion open" and "Closed", "Not selected" for the other supplier.
- Tests (`app/tests/RESULTS.md`, 7 Dec 2026): PGlite 1236 / 1236 plus T21 9 / 9; PostgreSQL 16 1236 / 1236. Cloud session (Linux).
- Helpers: the test writer wrote 285 acceptance tests from contract section 8 and found one real fault, fixed (a quote
  with a revoked invitation was marked "not selected"). The checker walked steps 1–8 from a fresh copy at both sizes: no
  privacy or boundary failure; its smaller findings were fixed (list in `milestones/m4-discussion-room/README.md`), no
  second round.
- Untested: anything of m4 on the owner's Windows PC; the fallback participant; screen readers.
- This job file was written by Claude as a draft, not through `/write-prompt-file`, and stood at the top of the repo
  only on the review branch `m4-discussion-room` (dde1831 … 9f85d06), pushed before the yes; saved to `main` after it.

## What was decided
- The owner's "continue working" (7 Dec 2026, 13:46 Amsterdam) started the job; the owner's "yes go work" (7 Dec,
  15:14) approved it (H-7) and asked for the next step. The owner did not say whether the demo was tried on the PC, and
  did not comment on Claude's choices A60–A67; they stand as assumptions in `decision-log.md` and can be changed later.
- Still open, not decided: pricing, commissions, legal obligations (including any effect of opening or closing a
  discussion), launch jurisdictions, sealed bids versus "as received", final roles of the eight workspaces and 16
  JARVIS specialists.
- Next job: m5 "JARVIS (simulated)" from the build plan, started on the same "go work".
