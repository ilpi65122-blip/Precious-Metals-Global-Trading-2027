> **Finished job** (7 December 2026). m5 "JARVIS (simulated)" was approved by the owner ("yesw", 7 Dec, 21:50 Amsterdam) and saved to `main`. The owner started it on the Windows PC (tower, desk and the empty Draft case seen after a reset); a full walk of section 4d was not reported.

# Instruction: Job m5, "JARVIS (simulated)" (a build: the fifth code job of the local demo)

> **Draft job file, on the review branch only.** Geo said "yes go work" on 7 Dec 2026 (15:14 Amsterdam), after the m4
> report: yes on m4, and go on with the next step. This file was written directly by Claude from the approved design
> review, not through the `/write-prompt-file` questions (Geo was away); the choices are under "Claude decides" for Geo
> to confirm or change. It is not on `main`: it goes there with the job, after Geo's yes.

Read this file first. Follow CLAUDE.md for who does what, and `Precious-Metals-Global-Trading-2027/CLAUDE.md` for the
project's working instructions. Everything in `milestones/m2-rfq-quotes/instruction.md` still applies unless this file
says otherwise ("Not allowed yet", "Design", "Where to work", "Agents", "After my yes", "Working means").

## Task
Build step 4 of the demo story on top of m4: **JARVIS explains and drafts; a named person decides.** Build plan row
"m5 JARVIS (simulated)" of the approved design review (`milestones/m0-demo-design/DESIGN-REVIEW.md`, part 5), which
covers `BLUEPRINT.md`, chapter 7 and chapter 9, Phase 1. JARVIS is **simulated**: rule-based sentences, no AI model, no
paid service, nothing sent anywhere. It runs as a separate program without database access.

At the end, on my Windows PC, I can do this (after loading the sample story; `npm run demo` starts JARVIS too):
1. As Priya, the control tower shows "JARVIS: online · events behind 0 · drafts pending 0 · refused posts 0 · tasks
   written 5".
2. As Ana, the desk shows "JARVIS queue: 1 for you (1 revision comparison)". On the case, the JARVIS panel says
   "SYNTHETIC DEMO · SIMULATED JARVIS · rule-based · not advice" and shows "Revision comparison · B r1 → r2" with its
   citation. Before a review: "To ask JARVIS for an explanation, mark the comparison as reviewed first".
3. Mark the comparison as reviewed, click **Ask JARVIS to explain S-1 as Ardent Vale Bullion (A)**, reload after a
   moment: six cited lines (same basis; C's goods total 99.90 lower; C's 3 gaps; B's known total 49,870.20 and the
   219.90 threshold; B's revision; C's validity before the deadline). No ranking, no advice.
4. Under it, a **draft** "from JARVIS 02, to Cara (C)": "Please state freight, insurance and tax status for RFQ-0001.
   Your revision 1 is kept unchanged." I can edit it, then **Approve and request correction as Ardent Vale Bullion
   (A)**: the ribbon reads `Correction requested · Cara (C) · Submit revised quote`. Or **Reject this draft**.
5. As Cara: the desk shows a notification preview with the reason only, and her case shows "JARVIS · your completeness
   check" for her own r1 (3 gaps). She sees no explanation, no draft, nothing about B. She submits r2.
6. As Ana: "Revision comparison · C r1 → r2"; the S-1 explanation is "out of date"; after a new review and ask:
   "Both totals known. C r2 49,790.30 SYN is 79.90 lower than B r2 49,870.20 SYN. Both exclude tax."
7. As Priya: **Pause JARVIS**. Everything of steps 1 to 5 of the demo story still works by hand (review, correction by
   the m3 button, discussion); an "Ask JARVIS" waits. **Resume JARVIS**: the waiting answer appears.
8. Ben sees only completeness checks of his own revisions. Priya sees counts only, never a JARVIS text.

## Sources
As in the m2 job file, plus for m5: design review 3.4 ("Step 4: JARVIS explains and drafts the correction", the trade
desk's "JARVIS queue", the control tower), 4.1 (rows "JARVIS: explanation, revision comparison", "JARVIS: approve a
draft", "Pause/resume JARVIS"), 4.2 ("JARVIS task / draft"), 4.3 ("JARVIS isolation", "Operator metadata only"), 4.4
(the "JARVIS reacts" and "Preview notification" columns), part 5 (row m5; tests T8, T15, T16, T17, T20, T1 JARVIS part,
T9 JARVIS part, T3 "pending JARVIS drafts → blocked"), part 6 (specialists 02 and 04 only). `BLUEPRINT.md` chapter 7.
The code to build on: `app/` on `main`.

## Start from
`main` (1236 + 9 tests green). All of m1 to m4 keeps working; change an earlier test only where m5 changes the rule it
tests, and say so.

## Output
- Migration `006_jarvis` (up and down): `service_tokens` (hash only), `jarvis_state`, `jarvis_event_acks`,
  `jarvis_requests`, `jarvis_tasks` (`UNIQUE (source_key, kind)`, append-only), `jarvis_drafts` (`reviewer_user_id NOT
  NULL`, `UNIQUE (task_id, audience_user_id)`, decision once by the reviewer), `notification_previews`, row-level
  security, the operator's view `jarvis_health`.
- The worker `src/jarvis/` (a separate program; imports nothing from the app; no database) and the three service routes
  under `/jarvis-api` with a token.
- Engine actions: `jarvis.explain.request`, `jarvis.draft.approve`, `jarvis.draft.reject`, `jarvis.pause`,
  `jarvis.resume`. An approval runs the correction request in the same transaction.
- Screens: the JARVIS panel on the buyer's and the supplier's case page, the desk's queue line and notification
  previews, the control tower's health line with pause and resume.
- `npm run demo` starts the worker as its own process; `npm run jarvis` starts it alone; `PMGT_JARVIS=off` leaves it out.
- Updated `app/docs/api-contract.md` (section 9) and `app/docs/data-model.md` before the test writer;
  `app/SETUP-WINDOWS.md` (review branch `m5-jarvis-simulated`); `app/tests/RESULTS.md`; `decision-log.md`;
  `milestones/m5-jarvis-simulated/README.md`.
- Tests: **T8** (citations equal the snapshot's revisions; out of date after a change), **T9** JARVIS part (revision
  comparison created once), **T15** (crash after the task was saved and before the acknowledgement: one task, one
  draft), **T16** (the token is refused on `/api` and pages; a context excludes notes, room messages and other
  organizations' data; no token → 401), **T17** (JARVIS paused or off: all five steps work by hand), **T20** (operator:
  counts only), **T1** JARVIS rows (a supplier has no explanation or comparison task; another person's task id → 404;
  row-level security returns 0 foreign rows), **T3** part (a pending draft to a person who lost access → blocked),
  **T13** and **T14** rows for the five actions, **T21** for the panel.

## Done when
As in the m2 job file, with the tests above, "Task" steps 1 to 8 walked at 1440 × 900 and 390 × 844 with the worker
running as its own process, and m6 not built. I tried it once on my PC and gave my yes.

## Claude decides (listed for Geo)
- JARVIS answers only when asked ("Ask JARVIS to explain", once per reviewed comparison) and writes, unasked, only
  three small things: a completeness check for a supplier's own revision, a revision comparison for the buyer, and a
  deadline note. No specialist beyond 02 and 04.
- The server builds what JARVIS may read for each event and decides who a task is for; JARVIS only words it. The
  server refuses a line without a citation, with a citation it was not given, or with a ranking or advice word.
- "Out of date" and "superseded" are computed, never stored. A decided draft is final.
- A draft is addressed to the person who submitted the revision; its reviewer is the buyer who asked. The addressed
  person never sees the draft, only the correction and a preview.
- Notification previews are built only for a correction request (by hand or by draft). The others stay not built.
- The token: random at each `npm run demo`, kept in memory; only its hash is stored. `.env` holds one only if I start
  the worker by hand.
- "Online" means seen in the last 10 seconds. Pause needs no reason.
- Never: pricing, commissions, legal obligations, jurisdictions, sealed bids versus as received, the final roles of the
  eight workspaces and 16 JARVIS specialists (02 and 04 are simulated as the design review planned; their roles stay
  proposals). No real AI model, no paid service.

## Result
- `app/`: m5 on top of m4: migration `006_jarvis` (`service_tokens`, `jarvis_state`, `jarvis_event_acks`,
  `jarvis_requests`, `jarvis_tasks`, `jarvis_drafts`, `notification_previews`, view `jarvis_health`), the worker as a
  separate program (`npm run jarvis`, started by `npm run demo`) that reads `/jarvis-api` with a token and has no
  database access, the actions ask / approve draft / reject draft / pause / resume, the JARVIS panel on the case, the
  desk queue, the tower's health card, the correction preview on the supplier's desk.
- Tests (`app/tests/RESULTS.md`, 7 Dec 2026): PGlite 1736 / 1736 plus T21 11 / 11; PostgreSQL 16 1736 / 1736. Cloud session (Linux).
- Helpers: the test writer wrote 499 acceptance tests from contract section 9; no fault in the app, six gaps in the
  contract, closed. The checker walked steps 1–8 from a fresh copy at both sizes with the worker as its own process:
  all nine checks passed; its small findings were fixed (list in `milestones/m5-jarvis-simulated/README.md`), no
  second round.
- Untested: a full walk on the owner's Windows PC (only the start was seen there); the demo itself on PostgreSQL;
  screen readers.
- This job file was written by Claude as a draft, not through `/write-prompt-file`, and stood at the top of the repo
  only on the review branch `m5-jarvis-simulated` (dbbe801 … 92cd51f), pushed before the yes; saved to `main` after it.

## What was decided
- The owner's "yes go work" (7 Dec 2026, 15:14 Amsterdam) started the job; the owner's "yesw" (7 Dec, 21:50), in
  answer to "the JARVIS step is finished and waiting for your yes", approved it (H-8). The owner did not comment on
  Claude's choices A68–A75; they stand as assumptions in `decision-log.md` and can be changed later.
- The owner asked "thats it?" on seeing the empty start after a reset: the JARVIS panel appears once a request is
  published, and "Load the sample story" on the control tower is the shortcut. No change was asked for.
- Still open, not decided: pricing, commissions, legal obligations, launch jurisdictions, sealed bids versus "as
  received", final roles of the eight workspaces and 16 JARVIS specialists (02 and 04 are simulated only).
- Next job: m6 "Release check" from the build plan, only on the owner's word.
