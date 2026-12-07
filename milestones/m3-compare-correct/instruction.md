> **Finished job** (7 December 2026). m3 "Compare and correct" was approved by the owner ("yes", 7 Dec) and saved to `main` together with m2. No try on the owner's Windows PC was reported.

# Instruction: Job m3, "Compare and correct" (a build: the third code job of the local demo)

> **Draft job file, started early.** Geo said "go" on 7 Dec 2026 (project chat, 07:52 UTC) to start this step while
> trying m2. m2 is **not approved yet**: its job file is still `instruction.md` at the top of the repo, so this one
> waits here. When m2 is saved to `main`, this file moves to the top of the repo as the open job. If Geo asks for
> changes to m2, they are made on `m2-rfq-quotes` and this branch is rebuilt on top.
> Written directly by Claude from the approved design review, not through the `/write-prompt-file` questions
> (Geo was away); the choices are under "Claude decides" for Geo to confirm or change.

Read this file first. Follow CLAUDE.md for who does what, and `Precious-Metals-Global-Trading-2027/CLAUDE.md` for the
project's working instructions. Everything in `milestones/m2-rfq-quotes` and the m2 job file still applies unless this
file says otherwise ("Working means", "Design", "Light or dark", "Not allowed yet", "Agents" are the same and are not
repeated).

## Task
Build step 3 of the demo story and the correction loop on top of m2: the buyer compares the quotes side by side with
their gaps, records what she reviewed, and returns a quote to its supplier with a reason; the supplier answers with a
new revision. Build plan row "m3 Compare and correct" of the approved design review
(`milestones/m0-demo-design/DESIGN-REVIEW.md`, part 5), which covers `BLUEPRINT.md`, chapter 9, Phase 1.

At the end, on my Windows PC, I can do this (after loading the sample story, or typing m2 steps 2 to 5):
1. As Ana, see the **comparison** on the case page: one column per supplier (Quillstone (B) r2, Velmora (C) r1), rows
   Price basis, Unit price, Goods total, Freight, Insurance, Tax status, Known total, Valid until, Selectable, History.
   Velmora's blanks read "GAP · not stated"; its Known total reads "cannot total (3 gaps)". Quillstone's reads
   49,870.20 SYN. No ranking, no "best", no all-in figure for a quote with gaps.
2. As Ana, click "Mark this comparison as reviewed": the page says "Reviewed as S-1 at D1 11:30 · current".
3. As Ben, submit revision 3 (49.75). As Ana, the page says "A quote changed since you reviewed it" (S-1 is out of
   date); she marks it again (S-2).
4. As Ana, "Request missing information from Velmora Metals (C)" with the reason "Please state freight, insurance and
   tax status.". The ribbon reads `Correction requested · Cara (C) · Submit revised quote · … · gaps 3`. A second
   request on the same revision is refused.
5. As Cara, see `Correction requested · Cara (you) · Submit revised quote`, the buyer's reason, "Your r1 is kept as
   submitted (returned, not selectable).", and submit revision 2 (freight 140.00, insurance "in freight", tax
   "excluded", valid until D3 17:00). She sees nothing of the comparison or of Ben.
6. As Ana, the ribbon reads `Revised quote under review · Ana (A) · Compare and decide · … · gaps 0`; Velmora's column
   shows r2 with Known total 49,790.30 SYN and "r1 returned for correction" in its history.
7. As Priya, move the clock past the quote deadline (D2 17:00): a free revision is still refused, but a supplier with
   an open correction request can still answer until decide-by (D4 17:00); after that "Decide-by passed".
8. As Ben, Bo, Dev, Priya: nothing of the comparison, the snapshots or Cara's correction (404, empty lists, no price
   or term for the operator).

Opening a discussion (m4) and JARVIS explanations and drafts (m5) are later jobs; the screen says so where their
buttons would be.

## Sources
As in the m2 job file, plus for m3: design review 3.3 (gates G-Current, G-Freshness and their texts), 3.4 (sketches
"Step 3: compare, with the gap" and "Correction loop (Cara)"), 4.2 (quote states, comparison snapshot), 4.3
("Correction once per revision", "Snapshot integrity"), 4.4 (`correction.requested`), part 5 (row m3; tests T7, T9,
T18, T24), A11, A12, A14, A15. The code to build on: `app/` on branch `m2-rfq-quotes`.

## Start from
Branch `m2-rfq-quotes` (692 + 5 tests green). All of m1 and m2 keeps working; change an earlier test only where m3
changes the rule it tests, and say so.

## Output
- Migration `004_compare_correct` (up and down): `comparison_snapshots` (immutable; `UNIQUE (case_id, hash)`),
  `correction_requests` (immutable; `revision_id UNIQUE`, reason `NOT NULL`), row-level security (snapshots: buyer
  only; correction requests: buyer and that supplier), the widened case-status rules.
- Engine actions in the transition table: save a comparison snapshot; request a correction; a supplier's revision that
  answers a correction (the existing revise action, inside the correction window).
- Gates with exact texts: "Replaced by r2" (with the real number), "Returned for correction", "Withdrawn by the
  supplier", "Quote expired", "Decide-by passed", "A quote changed since you reviewed it" (shown; the 409 on opening a
  discussion is m4).
- Updated `app/docs/api-contract.md` and `app/docs/data-model.md` before the test writer; `app/SETUP-WINDOWS.md`
  (review branch `m3-compare-correct`, steps 1 to 8); `app/tests/RESULTS.md`; `decision-log.md`;
  `milestones/m3-compare-correct/README.md`.
- Tests: **T7** (gap → no known total, no ranking, "GAP · not stated", never zero), **T9** (correction loop: r1 kept
  and returned, r2 closes the gaps, correction twice → 409; the JARVIS revision-comparison task of T9 is m5),
  **T18** (stale snapshot: computed, not stored; B revises after S-1 → S-1 out of date; the `room.open` 409 is m4),
  **T24, m3 part** (a correction on a superseded, returned, withdrawn or expired revision → 409 with its blocked
  reason; the comparison's "Selectable" row shows the same reasons), **T13** and **T14** rows for the new actions,
  **T1** rows (suppliers and outsiders see no snapshot and no foreign correction), **T10** rows (answer to a correction
  after the quote deadline; refused after decide-by), **T21** for the comparison and the correction form.

## Done when
As in the m2 job file, with the tests above, "Task" steps 1 to 8 walked at 1440 × 900 and 390 × 844, and m4 to m6 not
built. I tried it once on my PC and gave my yes (after my yes on m2).

## Claude decides (listed for Geo)
- The comparison is always computed live on the case page; "reviewed" is an explicit button that saves an immutable
  snapshot (S-1, S-2 …). Saving the same set twice returns the same snapshot.
- A correction can be requested on any current, valid quote (not only one with gaps), once per revision, with a reason.
- Case status when several things are true: any open correction → "Correction requested" (responsible: the supplier's
  person who submitted the returned revision); else, if a current revision answers a correction → "Revised quote under
  review"; else "Quotes under review".
- The "Selectable" row says what would block opening a discussion (m4); nothing can be selected in m3.
- Never: pricing, commissions, legal obligations, jurisdictions, sealed bids versus as received, the final roles of the
  eight workspaces and 16 JARVIS specialists.

## Result
- `app/`: m3 on top of m2: migration `004_compare_correct` (`comparison_snapshots`, `correction_requests`,
  `outbox_events.buyer_only`), the live comparison with gaps, review snapshots with the "out of date" check, correction
  requests with a reason, the supplier's answer until decide-by, the states "Correction requested" and "Revised quote
  under review".
- Tests (`app/tests/RESULTS.md`, 7 Dec 2026): PGlite 949 / 949 plus T21 7 / 7; PostgreSQL 16 949 / 949. Cloud session (Linux).
- Helpers: the test writer wrote 255 acceptance tests from contract section 7; 6 failed on three real faults, all fixed
  (a supplier could read the "comparison reviewed" event; two states were called final on the buyer's page). The
  checker walked the m3 steps 1–8 from a fresh copy at both sizes: all six checks yes; one wrong step in the setup guide
  was corrected (guide text only, so no second round).
- Untested: anything of m3 on the owner's Windows PC; two refusal texts the API cannot reach (RESULTS.md).
- This job file was written by Claude as a draft, not through `/write-prompt-file`, and never stood at the top of the
  repo: the job was started on the owner's "go" before m2 was approved and was approved together with it.
- Review branch `m3-compare-correct` (356cf7a … 1e35152) pushed before the yes; saved to `main` after it.

## What was decided
- The owner's "go" (7 Dec 2026, 08:52 Amsterdam) started the job early; the owner's "yes" (7 Dec, 09:48) approved it
  together with m2 (H-6). The owner did not say whether the demo was tried on the PC, and did not comment on Claude's
  choices A53–A59; they stand as assumptions in `decision-log.md` and can be changed in a later job.
- "The JARVIS comparison" was read as this step; JARVIS itself stays in m5.
- Still open, not decided: pricing, commissions, legal obligations, launch jurisdictions, sealed bids versus "as
  received", final roles of the eight workspaces and 16 JARVIS specialists.
- Next job (owner's choice): m4 "Discussion room" from the build plan, prompt file via `/write-prompt-file`.
