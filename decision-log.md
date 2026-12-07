# Decision log

The decision log the project's working instructions ask for
(`Precious-Metals-Global-Trading-2027/CLAUDE.md`). Kept by Claude at the end of each job
(CLAUDE.md, "5 Responsibility", "Living documents"). I make the decisions; Claude writes them down.
Every row cites its source. Details of each job are in its prompt file,
`milestones/<job>/instruction.md`, "What was decided".

New decisions use the fields `BLUEPRINT.md`, chapter 1, asks for: ID, owner, date, source, scope
and the choice it supersedes.

## 1 My decisions

| ID | Owner | Date | Decision | Scope | Source | Supersedes |
|---|---|---|---|---|---|---|
| H-1 | Me | 2026-12-04 | The course harness is used for this project, as in the Diesel repo. | Process | This chat (harness setup) | — |
| H-2 | Me | 2026-12-04 | The source folder lives unchanged in `Precious-Metals-Global-Trading-2027/`; the demo will go in `app/`. | Process | This chat (harness setup) | — |
| H-3 | Me | 2026-12-04 | The first job is a design review with no code; I give feedback before any code is written. | Job m0 | My first prompt (`instruction.md`) | — |
| H-4 | Me | 2026-12-04 | Pricing, commissions, legal obligations and launch jurisdictions stay open. | All | My first prompt (`instruction.md`) | — |
| D-1 | Me | 2026-12-05 | One discussion room per request; opening it closes the request to new quotes. | Demo design | My answer in the project chat, 5 Dec 08:58 | A6 (assumption) |
| D-2 | Me | 2026-12-05 | The buyer may open a discussion on a quote with gaps: each gap is acknowledged and carried into the room agenda. | Demo design | My answer in the project chat, 5 Dec 08:58 | A19 (assumption) |
| D-3 | Me | 2026-12-05 | Reuse only Diesel's stack and patterns, written fresh; no Diesel code, contract, signature, invoice, payment or fee modules. | Build jobs | My answer in the project chat, 5 Dec 08:58 | — |
| D-4 | Me | 2026-12-05 | Bolder look now, "like Diesel but more unique and spontaneous": dark background, motion, a richer public site. The m1 light look was "very basic". | Demo design | My answers in the project chat, 5 Dec 13:13–13:14 | A9 (light theme) |
| D-5 | Me | 2026-12-05 | Keep building the next steps (requests, quotes, comparison, room) alongside the design work. | Build jobs | The project chat, 5 Dec 13:20 | — |
| H-5 | Me | 2026-12-05 | m1 Spine approved: tried once on my PC ("it opened"), then, after the redesign rounds (D-4, A36, A38), "Save m1 with the new look to main, and build m2 on top and continue". | Job m1 | The project chat, 5 Dec 13:12 and 21:07 | — |
| H-6 | Me | 2026-12-07 | m2 Requests and quotes and m3 Compare and correct approved: "go" (start the comparison step while I try step two), then "yes" after the m3 report. I did not say whether I tried them on my PC. | Jobs m2, m3 | The project chat, 7 Dec 08:52 and 09:48 (Amsterdam) | — |
| H-7 | Me | 2026-12-07 | m4 Open discussion and room approved, and the next step started: "continue wokin" (start), then "yes go work" after the m4 report. I did not say whether I tried it on my PC. | Job m4; start of m5 | The project chat, 7 Dec 13:46 and 15:14 (Amsterdam) | — |
| H-8 | Me | 2026-12-07 | m5 JARVIS (simulated) approved: "yesw", in answer to "the JARVIS step is finished and waiting for your yes". I had started the demo on my PC and asked "thats it?" on the empty start; I did not say whether I walked section 4d. Whether the yes also starts the release check (m6) is not said | Job m5 | The project chat, 7 Dec 21:46 and 21:50 (Amsterdam) | — |
| H-9 | Me | 2026-12-07 | Start the release check (m6): "continue", in answer to "the release check is the only step left and starts when you say so; now, or after you try JARVIS?" | Start of m6 | The project chat, 7 Dec 21:56 (Amsterdam) | — |

Business decisions confirmed earlier: see `BLUEPRINT.md`, chapter 1, "Confirmed by the user".

## 2 Earlier assistant suggestions (not confirmed)

| Item | Source |
|---|---|
| Eight workspaces, an orchestrator with 16 specialist agents, memberships, commissions, VPS hosting, KYB, KYC, AML and custody controls. Planning targets only. | `BLUEPRINT.md`, chapter 1, "Earlier assistant outline" |

## 3 Proposals (not confirmed)

| Item | Source |
|---|---|
| Chapters 2–10 of `BLUEPRINT.md` are proposed defaults until I record approval. | `BLUEPRINT.md`, chapter 1, "How to read this blueprint" |
| Patterns from the Diesel project (case spine, correction loop, gates, scoped JARVIS, one-transaction engine). Proposed here; Diesel data and decisions do not carry over. | Diesel repo; DESIGN-REVIEW part 2 [D] |

## 4 New assumptions

| ID | Owner | Date | Assumption | Scope | Source |
|---|---|---|---|---|---|
| A1 | Claude | 2026-12-05 | JARVIS in the demo is simulated (rule-based text, no AI model call) | m0 demo | `instruction.md`; DESIGN-REVIEW part 2 |
| A2 | Claude | 2026-12-05 | Demo sign-in is a local persona switcher, no passwords | m0 demo | DESIGN-REVIEW part 2 |
| A3 | Claude | 2026-12-05 | Synthetic currency "SYN" and region "Region North" | m0 demo | DESIGN-REVIEW part 2 |
| A4 | Claude | 2026-12-05 | Fineness stored with one decimal (allows 999.9) | m0 demo | DESIGN-REVIEW part 2 |
| A5 | Claude | 2026-12-05 | Buyer sees quotes as they arrive (sealed bids is a further decision) | m0 demo | DESIGN-REVIEW part 8 |
| A6 | Claude | 2026-12-05 | One room per RFQ, closing the RFQ (decided: D-1) | m0 demo | `BLUEPRINT.md` ch. 4; DESIGN-REVIEW part 8 |
| A7 | Claude | 2026-12-05 | Demo clock the presenter can move, to show deadlines and expiry | m0 demo | DESIGN-REVIEW part 2 |
| A8 | Claude | 2026-12-05 | Notifications are local previews, never with confidential terms | m0 demo | DESIGN-REVIEW part 4.4 |
| A9 | Claude | 2026-12-05 | Light theme (ivory background) | m0 demo | `instruction.md` "Light or dark" |
| A10 | Claude | 2026-12-05 | Stack as in Diesel (Node + TypeScript, Fastify, server-rendered pages, SQL migrations, Vitest, PGlite default, PostgreSQL via DATABASE_URL); RLS as a second layer | Build jobs | DESIGN-REVIEW part 2; Diesel decision-log M1 |
| A11 | Claude | 2026-12-05 | Quote deadline ends free revisions; after it only answers to a correction request, until decide-by | m0 demo | DESIGN-REVIEW 3.3 |
| A12 | Claude | 2026-12-05 | Suppliers may submit with blanks; each blank becomes a gap, never a zero | m0 demo | DESIGN-REVIEW 3.3 |
| A13 | Claude | 2026-12-05 | A supplier not selected learns only "not selected" | m0 demo | DESIGN-REVIEW 3.4; Diesel M2 |
| A14 | Claude | 2026-12-05 | Revisions made before a revocation stay in history but cannot be selected | m0 demo | DESIGN-REVIEW T3 |
| A15 | Claude | 2026-12-05 | An expired quote is final: it cannot be revised, extended or selected | m0 demo | DESIGN-REVIEW 4.2 |
| A16 | Claude | 2026-12-05 | "Request access" on the public page sends nothing in the demo | m0 demo | DESIGN-REVIEW 3.4 |
| A17 | Claude | 2026-12-05 | Case spine, workflow engine, transition table, gates, database details and build plan are this review's proposals | m0 demo, build jobs | DESIGN-REVIEW parts 3–5 |
| A18 | Claude | 2026-12-05 | Operator control tower sees metadata only (no prices, terms, notes, messages) | m0 demo | DESIGN-REVIEW 3.4; `BLUEPRINT.md` ch. 3 |
| A19 | Claude | 2026-12-05 | Gaps may be carried into the room with explicit buyer acknowledgement (decided: D-2) | m0 demo | DESIGN-REVIEW 3.3, part 8 |
| A20 | Claude | 2026-12-05 | **Bea Admin**, Quillstone Refining (B), organization admin with membership permission `members.revoke` (own org only). Added because the design review needs an org admin but names none | m1 | `instruction.md` "Start from" |
| A21 | Claude | 2026-12-05 | Engine action **`case.open`** (membership permission `rfq.create`) creates a case in Draft and the buyer's assignment in one transaction; case ids `PMGT-2027-NNN` from a locked counter, so a failed open leaves no gap | m1 | `instruction.md` "Start from"; design review 4.3 |
| A22 | Claude | 2026-12-05 | Engine action **`case.cancel`**: buyer cancels a Draft case; Cancelled is final; reason optional | m1 | `instruction.md` "Start from" |
| A23 | Claude | 2026-12-05 | Platform grant **`demo.control`** (Priya only): move the demo clock forward (1–240 h, never back) and reset the demo. Design review 4.3 lists only `tower.view` and `jarvis.pause` | m1 | `instruction.md` "Start from" |
| A24 | Claude | 2026-12-05 | **Rui Reviewer and Rhea Reviewer** are in the sign-in list and see "Nothing here yet: the review queue comes later." (grant `review.queue`, no effect yet). Surnames chosen by Claude | m1 | `instruction.md` "Start from" |
| A25 | Claude | 2026-12-05 | One platform organization, "PMGT Platform (P)", holds Priya (Platform team) and Rui and Rhea (Platform review team); the team is shown as the membership title | m1 | `instruction.md` "Output" (seed) |
| A26 | Claude | 2026-12-05 | Seed permissions: Ana `rfq.create`; Ben, Cara, Dev `quote.submit` (no effect until m2); Bo none; Bea `members.revoke` | m1 | Design review 3.2, 4.1 |
| A27 | Claude | 2026-12-05 | Status codes: 404 when the target is hidden (case without an assignment, another org's membership, tower for non-operators, signed out, revoked); 403 when the target is visible but the permission is missing (e.g. Bo or Dev opening a case, anyone but Priya moving the clock); 409 stale version / wrong state / reused key; 422 invalid input | m1 | `BLUEPRINT.md` ch. 5; `app/docs/api-contract.md` 2.2 |
| A28 | Claude | 2026-12-05 | Revoking a membership also revokes that person's case assignments in that organization, in the same transaction; case versions do not change | m1 | Design review 4.1, T3(b) |
| A29 | Claude | 2026-12-05 | Refused reads (a hidden case, its audit or events, the tower) are also written to the audit as `denied`; they count in the tower's "Denied requests" | m1 | Design review 3.4 (tower), 4.1 |
| A30 | Claude | 2026-12-05 | After a reset, the new audit history starts with one `demo.reset` event (who reset it); the old history is gone | m1 | `instruction.md` "Working means" 1 |
| A31 | Claude | 2026-12-05 | Demo clock: synthetic epoch D0 00:00 (a fixed date, never shown), start D0 09:00; header shows `Clock D[n] HH:MM` | m1 | `instruction.md` "Claude decides" |
| A32 | Claude | 2026-12-05 | The engine runs as the database owner; every page and API read runs as role `pmgt_app` (RLS by `app.user_id` / `app.org_id`) or `pmgt_operator` (views `case_metadata` and `audit_metadata` only) | m1 | Design review 4.3; `app/docs/data-model.md` |
| A33 | Claude | 2026-12-05 | Session: signed cookie with a random secret generated on first run in `app/.local/` (not committed); SameSite=Lax; no CSRF token (local demo only) | m1 | `instruction.md` "Claude decides" |
| A34 | Claude | 2026-12-05 | Libraries: Fastify 5, @fastify/cookie, @fastify/formbody, PGlite 0.3, pg, tsx (runs TypeScript without a build step), dotenv, Vitest 3, Playwright (T21; browser download optional); own small HTML templating with escaping | m1 | D-3; A10 |
| A36 | Claude | 2026-12-05 | Look "Hallmark" for D-4: the blueprint palette turned to night (charcoal ground, ivory text, brass and a lighter gold), hallmark seals, ingot-shaped bars, molten light; CSS-only motion that stops under reduced motion. Public site sections: how it works, private by design, eight workspaces, JARVIS 16 specialists (proposed names), boundaries, roadmap | m1 | D-4 |
| A37 | Claude | 2026-12-05 | Default port 3027 instead of 3000, because Diesel holds 3000 on my PC | m1 | My try on 5 Dec |
| A38 | Claude | 2026-12-05 | "Vault" motion layer on top of the Hallmark look, after my ask to adapt Diesel's animation to metals and make it 3D and spontaneous. After my feedback (card covered the metals and city; not too similar to Diesel): turning vault-door dial, drifting light and gold dust on every page; hero picture in a gold frame that rocks gently, nothing on top of it, with hallmark punches stamped in below; swinging gold assay tag on sign-in; a turning 3D bar, an exploded quote and a "pour" of the case steps (labels only, no prices); 3D case ingot; pointer light and card tilt (small script `public/light.js`, decoration only, off on touch and under reduced motion). Fresh code, nothing copied from Diesel (D-3) | m1 | My look at the screenshots |
| A35 | Claude | 2026-12-05 | The ribbon shows the responsible person with the org letter ("Ana (A)") and "—" for an empty deadline; a closed case shows next action "none" | m1 | Design review 3.4 |
| A39 | Claude | 2026-12-05 | Buyer's case assignment gains `rfq.manage`; all request actions (save, publish, invite, revoke invitation, cancel request) need it. Supplier assignment = `case.view, quote.submit`, one per active member of the invited organization holding `quote.submit` | m2 | Instruction m2, "Start from"; design review 4.1 |
| A40 | Claude | 2026-12-05 | A supplier never reads the case row (status, version and gap count would reveal other suppliers). It reads its own slice (view `supplier_cases`), with its own wording ("Invited to quote", "Quote under review"), its own invitation's version and its own gap count | m2 | Instruction m2, "Working means" 3; BLUEPRINT ch. 3 |
| A41 | Claude | 2026-12-05 | T25: a new platform grant `org.status` for Priya Ops, and a small "Organizations" card on the control tower (suspend / reinstate with a reason). Members of a suspended organization stay signed in and can read, but every action is refused ("Supplier organization not active") | m2 | Instruction m2, "Claude decides" |
| A42 | Claude | 2026-12-05 | A published request cannot be edited; supersede is not built in m2 (the screen says so). The buyer can cancel a published request (case "Cancelled") | m2 | Instruction m2, "Claude decides"; design review 4.2 |
| A43 | Claude | 2026-12-05 | One more supplier can be invited after publishing, only before the quote deadline; an organization can hold one invitation per request, also after a revocation (no re-invite) | m2 | Design review 4.3; T26 |
| A44 | Claude | 2026-12-05 | After a revoked invitation the supplier gets "not found" everywhere; the buyer keeps the revisions, labelled "Invitation revoked"; that quote no longer counts for the case status or gap count | m2 | T3; instruction m2, "Claude decides" |
| A45 | Claude | 2026-12-05 | A withdrawn or expired quote is final for that invitation (no new quote); the supplier keeps reading its own history. With no live quote left before the deadline the case goes back to "Request issued" | m2 | A15; design review 4.4 |
| A46 | Claude | 2026-12-05 | The expiry sweep runs inside every clock move; its events have no person as actor (`system.demo_clock`). The ribbon deadline shows the quote deadline until it passes, then decide-by | m2 | Instruction m2, "Working means" 5 and 6 |
| A47 | Claude | 2026-12-05 | Sample story: a button for the holder of `demo.control`; plays steps 2 to 5 as Ana, Ben and Cara through the engine at D0 09:00, D0 14:00, D1 10:00, D1 11:30 (the design review's times), each event marked `demo.sample`; only on a fresh demo. The clock action accepts whole minutes as well as hours, for D1 11:30 | m2 | Instruction m2, "Claude decides"; design review 3.2 |
| A48 | Claude | 2026-12-05 | Form formats: times as demo labels ("D2 17:00", "D5"); amounts as decimal text; a request is priced "per fine gram" in "SYN" only; "per gross gram" exists only so that a mismatch can be refused (T23). Freight "0" is a stated zero, blank is a gap | m2 | Instruction m2, "Working means" 4 |
| A49 | Claude | 2026-12-05 | The buyer's block shows "Goods + freight" for a quote with no blanks (with its insurance and tax status beside it) and "No total: this quote has gaps" otherwise. No ranking, no "best". Not a landed cost or a recommendation | m2 | Instruction m2, "Design"; design review 3.4 |
| A50 | Claude | 2026-12-05 | A unit price whose goods total rounds to 0.00 is refused (422) | m2 | Test writer finding |
| A51 | Claude | 2026-12-05 | Request numbers are `RFQ-NNNN`, from the case number (one request per case, D-1) | m2 | Design review 3.4 |
| A52 | Claude | 2026-12-05 | Organization names stay readable to every signed-in trading member (the directory); what is private is who is invited and what they quote | m2 | BLUEPRINT ch. 3 |
| A53 | Claude | 2026-12-07 | m3 was started before my yes on m2, on Geo's "go" (7 Dec, to save time). It lives on its own branch `m3-compare-correct` on top of `m2-rfq-quotes`; its job file stays in `milestones/m3-compare-correct/` until m2 is closed. "The JARVIS comparison" was read as build-plan step m3 (the comparison); JARVIS itself stays in m5 | m3 | Chat 7 Dec; design review part 6 |
| A54 | Claude | 2026-12-07 | The comparison is live (always the current revisions); "Mark this comparison as reviewed" saves an immutable snapshot `S-n` of exactly that set. The same set is saved once. "Current" is computed, not stored: any revision, withdrawal, revocation or expiry makes it "out of date" | m3 | Design review 3.3 G-Freshness, 4.2 |
| A55 | Claude | 2026-12-07 | A correction can be requested on any current, valid quote (with or without gaps), once per revision, with a reason of 1 to 500 characters. The returned revision is kept unchanged and is not selectable; its gaps still count until the next revision | m3 | Design review 3.4 "Correction loop", 4.3 |
| A56 | Claude | 2026-12-07 | Status precedence: any open correction → "Correction requested" (responsible: the person who submitted the earliest returned revision; same time → supplier letter); else any answered correction → "Revised quote under review"; else "Quotes under review". "Revised quote under review" stays until a later job changes the state | m3 | Design review 4.2 |
| A57 | Claude | 2026-12-07 | An answer to a correction is accepted after the quote deadline, until decide-by, while the quote is valid (extends A11). The supplier's ribbon then shows decide-by as the deadline | m3 | Design review 3.3 G-Window |
| A58 | Claude | 2026-12-07 | The comparison shows "Known total" = goods + freight only when nothing is blank, columns in supplier-letter order, a "Selectable" line that only states whether a later step could use the quote and why not. No ranking, no sorting by price, no recommendation, no landed cost | m3 | Design review 3.4 "Step 3"; T7 |
| A59 | Claude | 2026-12-07 | The event "comparison reviewed" is readable by the buyer's organization only (`outbox_events.buyer_only`); a supplier never learns that or when the buyer compared | m3 | Test writer finding; design review 3.4 "Hidden from each supplier" |
| A60 | Claude | 2026-12-07 | m4 was started on Geo's "continue working" (7 Dec 13:46 Amsterdam), read as "go on with the next step of the approved plan". Its job file `instruction.md` is a draft by Claude, on the review branch `m4-discussion-room` only; nothing of m4 is on `main` before my yes | m4 | The project chat, 7 Dec; CLAUDE.md "2 Current pipeline" |
| A61 | Claude | 2026-12-07 | A discussion can be opened only from a current review (snapshot) of the comparison, on a separate confirmation page that checks the gates again and asks one tick per open gap (D-2). The page says that opening accepts nothing, signs nothing, orders nothing and moves no funds; the legal effect stays open | m4 | Design review 3.3 gates, 3.4 sketch "Step 5"; D-1, D-2 |
| A62 | Claude | 2026-12-07 | The room has two participants, as people: the buyer who opens it and the person who submitted the selected revision. Nobody else of either organization can open it. Adding a participant is not built | m4 | Design review 4.1 "Room thread"; BLUEPRINT ch. 5 |
| A63 | Claude | 2026-12-07 | Room actions (message, agenda item, resolve, private note, revoke participant, close) carry no version check, so two people can write at once; a one-time form key stops a double post. Each raises the case version and writes one audit row and one event; the texts are never copied into the audit or the events | m4 | Design review 4.3, 4.4 |
| A64 | Claude | 2026-12-07 | Either participant can close the discussion alone, with a reason; the case is then "Closed" and the room read-only for good. "Closed" says nothing about an agreement | m4 | Design review 4.2 |
| A65 | Claude | 2026-12-07 | A participant revoked by the buyer loses only the room, not the case; the discussion stays open with the buyer alone. A participant whose own organization ended their membership is shown as "access ended" and is no longer named as responsible | m4 | Design review 4.1 "Revoke invitation or participant"; checker finding |
| A66 | Claude | 2026-12-07 | Private notes are readable inside the writer's organization only (among room participants); their events too. The supplier not selected sees "Not selected" and is not told who was selected or at what price; a quote whose invitation was revoked earlier keeps its state | m4 | Design review 3.4 "Hidden from each supplier"; test writer finding |
| A67 | Claude | 2026-12-07 | On a phone the room is one column with jump links (Thread, Agenda, Private notes, Selected quote). The room's stamp reads "Discussion open · next: agree terms outside the platform" (from the design sketch). Notification previews for room events are not built | m4 | Design review 3.4 room sketch, 4.4 |
| A68 | Claude | 2026-12-07 | m5 was started on my reading of "yes go work" (yes on m4, go on with the next step named in the m4 report). Its job file is a draft by Claude, not written with Geo through `/write-prompt-file`; m5 stays on a review branch until Geo's yes | m5 | H-7; the project chat, 7 Dec 15:14 (Amsterdam) |
| A69 | Claude | 2026-12-07 | JARVIS answers only when the buyer asks (once per reviewed comparison) and writes unasked only three small things: a completeness check for a supplier's own revision, a revision comparison for the buyer, a deadline note. Only specialists 02 and 04 and the orchestrator are simulated; the roles of all 16 stay open | m5 | Design review 3.4 step 4, part 6 |
| A70 | Claude | 2026-12-07 | JARVIS is rule-based sentences (no AI model). It runs as a separate program with no database access; a token opens three routes only. The server builds what JARVIS may read per event, decides who a task is for, and refuses a line without a citation, with a citation it was not given, or with a ranking or advice word | m5 | Design review 4.3 "JARVIS isolation"; `BLUEPRINT.md` ch. 7 |
| A71 | Claude | 2026-12-07 | A task is written once; "current", "out of date", "closed" and a draft's "superseded" are computed, not stored. This differs from design review 4.2 (`open → done or dismissed`): nothing can be dismissed. A decided draft is final | m5 | Design review 4.2 |
| A72 | Claude | 2026-12-07 | A draft is addressed to the person who submitted the revision; its reviewer is the buyer who asked; only the reviewer reads and decides it. The addressed person sees only the correction request and a preview. If that person lost access, approval blocks the draft and requests nothing | m5 | Design review 4.1 "JARVIS: approve a draft"; T3 |
| A73 | Claude | 2026-12-07 | Notification previews are built only for a correction request (by hand or by draft): a row on the supplier's desk with the buyer's reason. Nothing is sent. The other previews of design review 4.4 are not built | m5 | Design review 4.4 |
| A74 | Claude | 2026-12-07 | The worker's token is random at each `npm run demo` and kept in memory; only its hash is stored. `.env` holds one only when the worker is started by hand. "Online" means seen in the last 10 seconds. Pause needs no reason | m5 | m5 build |
| A75 | Claude | 2026-12-07 | The tower shows "refused posts" instead of the sketch's "delivery failures" (nothing is delivered in the demo). The desk's queue line does not count the deadline note | m5 | Design review 3.4 control tower sketch |
| A76 | Claude | 2026-12-07 | m6 was started on "continue" (H-9) with a draft job file by Claude. "Release" is read as: the local synthetic demo is complete as designed; not a launch, and no item of `BLUEPRINT.md` chapter 10 is touched | m6 | Design review part 5, row m6; the project chat, 7 Dec 21:56 (Amsterdam) |
| A77 | Claude | 2026-12-07 | The release check is one command, `npm run release-check`, for Windows, macOS and Linux; it skips by name what a computer cannot run, uses a throw-away database folder (`PMGT_DATA_DIR`) for its live walk, and writes a result file that is not committed. m6 adds no screen, table or story step | m6 | m6 build |
| A78 | Claude | 2026-12-07 | The JARVIS worker started by `npm run demo` stops by itself when it cannot reach that demo ten times in a row; a worker started by hand keeps trying | m6 | m5 checker finding (hard stop left the worker running) |

## 5 Open checks

| Item | Owner | Blocks | Source |
|---|---|---|---|
| Original ChatGPT conversation, earlier business decisions, original metals images and PDFs are missing. | Me | Reconciling chapter 1 | Source `README.md`, "Missing sources" |
| Every launch review item is open. | Me | Real participant data, commercial use, release | `BLUEPRINT.md`, chapter 10 |
| Further: sealed bids vs as received; operator visibility beyond metadata | Me | Buyer screens; control tower | DESIGN-REVIEW part 8 |
| Product spec gaps: bar sizes, accepted refiners, serials, currency, region, delivery terms, tax, insurance, quote firmness | Me | Real lots beyond the synthetic example | DESIGN-REVIEW part 1, G2–G5 |
| Legal effect (if any) of "Open discussion" | Me + counsel | Wording beyond the demo | `BLUEPRINT.md` ch. 4; DESIGN-REVIEW part 7 |
| m1: revoking a member's case assignments (A28): **closed in m2**, T22 rerun and T3 (b) pass on both databases | Claude | — | `app/tests/RESULTS.md` |
| m2 and m3: approved (H-6) and on `main`, but not run on my Windows PC; supersede and notification previews not built; A53–A59 (Claude's m3 choices) not commented by me | Me | Nothing (approved); try when convenient | `milestones/m2-rfq-quotes/README.md`, `milestones/m3-compare-correct/README.md` |
| m1: no CSRF token on forms (A33); needed before anything leaves localhost | Me | Any non-local use | m1 build |
| m1: on my Windows PC only the start ran (port 3001); `npm test`, PostgreSQL tests and Playwright T21 not run there | Me | Nothing (m1 approved); rerun when convenient | `app/tests/RESULTS.md` |
| Port 3000 clashes with the Diesel demo on my PC; m1 started on 3001 | Me | Convenience only | My try on 5 Dec |
| m4: approved (H-7) and on `main`, but not run on my Windows PC; notification previews and adding a participant not built; A60–A67 (Claude's m4 choices) not commented by me | Me | Nothing (approved); try when convenient | `milestones/m4-discussion-room/README.md` |
| m5: approved (H-8) and on `main`; on my Windows PC only the start was seen; A68–A75 (Claude's m5 choices) not commented by me | Me | Nothing (approved) | `milestones/m5-jarvis-simulated/README.md` |
| m6: release check built and passed in the cloud session, on the review branch `m6-release-check`, **not on `main`**; `npm run release-check` not run on my Windows PC; A76–A78 not commented by me | Me | Saving m6 to `main` | `milestones/m6-release-check/RELEASE-CHECK.md` |
