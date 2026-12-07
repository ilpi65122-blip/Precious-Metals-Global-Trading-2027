> **Finished job** (7 December 2026). m2 "Requests and quotes" was approved by the owner ("yes", 7 Dec) and saved to `main` together with m3. No try on the owner's Windows PC was reported.

# Instruction: Job m2, "Requests and quotes" (a build: the second code job of the local demo)

Read this file first. You are a new Claude session. You have not seen the chat
that wrote this file. Follow CLAUDE.md for who does what, and
`Precious-Metals-Global-Trading-2027/CLAUDE.md` for the project's working instructions.

## Task
Build steps 1 and 2 of the demo story on top of the m1 spine: the buyer writes a request for quotation
(RFQ) on her case and invites suppliers, and each invited supplier quotes in private and may revise or
withdraw. This is a build, the second row ("m2 RFQ and quotes") of the build plan in the approved design
review (`milestones/m0-demo-design/DESIGN-REVIEW.md`, part 5), which covers `BLUEPRINT.md`, chapter 9,
Phase 1 (request and private quotes).

At the end, on my Windows PC, I can do this:
1. Start the demo with one command and sign in as before (everything of m1 still works).
2. As Ana Buyer, open a new case (`PMGT-2027-001`, with m1's "Open a new case"), fill in the request (gold bars, 1,000.000 g gross, fineness
   999.0 ‰, currency SYN, Region North, delivery window D5 to D9, quote deadline D2 17:00, decide by
   D4 17:00), see "Fine g 999.000" computed by the server, tick Quillstone (B) and Velmora (C), save the
   draft, see the supplier preview (never the invite list), and publish. Ana's ribbon reads
   `Request issued · Invited suppliers · Submit your quote · D2 17:00 · v[n] · gaps 0`.
3. As Ben Seller (B), see the case on his desk as "Invited to quote", open it, see the lot, delivery and
   deadlines (not who else is invited), and submit revision 1: 50.10 SYN per fine gram, freight 150.00,
   insurance "in freight", tax "excluded", valid until D3 17:00. The server shows goods total 50,049.90.
4. As Ben, submit revision 2 (49.80, freight 120.00): r1 stays in his history as "superseded".
5. As Cara Seller (C), submit revision 1 with freight, insurance and tax left blank (49.70, valid until
   D2 12:00). She is told each blank "will show as a gap to the buyer".
6. As Ana, see both quotes on the case page, each with its revisions, and Cara's three gaps shown as
   "GAP · not stated" (never as zero, no total for Cara). The ribbon reads `Quotes under review · Ana (A) ·
   Compare and decide (comes in m3) · … · gaps 3` (the responsible person is written as in m1, A35).
   A free revision keeps the status "Quotes under review"; "Revised quote under review" is for an
   answer to a correction (m3).
7. As Ben, see nothing of Cara (and Cara nothing of Ben); as Bo, Dev and a revoked person, see nothing.
8. As Ana, revoke Velmora's invitation with a reason: Cara's next click on the case gives "not found".
9. As Priya Ops, move the clock past a quote's "valid until": that quote shows "Validity ended at …";
   past the quote deadline a free revision is refused with "Quote deadline passed". The control tower
   still shows metadata only (no prices or terms).
10. As Priya Ops, use the demo panel to load the sample story (steps 2 to 5 played by the synthetic
    people), so I do not have to type it each time, and reset the demo.

Every change goes through the one workflow engine (design review, 3.1), except the reset.
Comparison snapshots and correction requests (m3), the discussion room (m4) and JARVIS (m5) are later jobs.
Work on your own without stopping to ask, until the stop point in "Not allowed yet".
Anything not decided here: you decide, and note it in your final message.

## Sources
Read in this order:
1. `Precious-Metals-Global-Trading-2027/BLUEPRINT.md`, chapter 1 (evidence status: what is confirmed).
   Then chapters 3 (permissions), 4 (workflow: request, invitation, quote, revision), 5 (architecture and
   reliability: 404, 409, 422, one transaction), 6 (data model, units, "unknown is not zero") and 9.
2. `Precious-Metals-Global-Trading-2027/CLAUDE.md`: the working rules (synthetic only, decision log,
   "for each increment describe the user journey, permissions, data changes, failure states, tests and
   rollback", "check tenant isolation, revocation, audit and decimal units").
3. `milestones/m0-demo-design/DESIGN-REVIEW.md` (v2, approved on 5 Dec 2026): **the design to follow.**
   For m2 the parts that matter are: 3.1 (case spine), 3.2 (cast, the lot and the quote table: the exact
   synthetic figures), 3.3 (gates G-Eligibility, G-Window, G-Validity, G-Currency, G-Completeness and their
   exact blocked-reason texts), 3.4 (sketches "Step 1: create the RFQ and invite" and "Step 2: suppliers
   quote privately"), 4.1 (permissions), 4.2 (case status table; RFQ, invitation, quote and gap states),
   4.3 (database rules), 4.4 (event catalogue), part 5 (build plan row m2 and tests T1, T2, T3, T6, T10,
   T23, T25, T26), A11, A12, A15.
4. `milestones/m1-spine/instruction.md` ("Result", "What was decided") and `milestones/m1-spine/README.md`:
   what m1 built. Then the code you build on: `app/docs/api-contract.md`, `app/docs/data-model.md`,
   `app/src/engine/` (workflow, transitions, actor), `app/migrations/`, `app/src/reads.ts`,
   `app/src/web/views.ts`, `app/public/app.css` and `app/public/vault.css`, `app/tests/acceptance/helpers.ts`.
5. `decision-log.md`: my decisions D-1 to D-5, assumptions A1 to A38, and the open checks (two of them
   are for this job: rerun T22 and T3(b) now that suppliers get assignments).

Source for rules: 1 and 2. Source for design and synthetic data: 3. When 3 and `BLUEPRINT.md` differ,
the design review wins for the demo (it was approved later); note the difference in your report.
Ignore for this job: `References/*.pdf` (snapshots that match `BLUEPRINT.md`), `INITIAL-PROMPT.txt`,
`harness-notes.md`, the Diesel repo (D-3: patterns only, no code).

## Can Claude open them?
- All the files above are in this repo. Read the design review in parts (about 620 lines).
- Do not open the ChatGPT link in the source `README.md`: it needs my sign-in. The original images and
  PDFs are lost; do not recreate them.
- On my PC: Node.js runs the demo (m1 started there). PostgreSQL on my PC is not checked; PGlite is the default.
- In your own session: if PostgreSQL cannot run where you work, report the PostgreSQL tests as "not run
  on PostgreSQL". Never write that they passed.
- If `BLUEPRINT.md`, the source `CLAUDE.md`, the design review or the m1 app cannot be read, stop and tell me.

## Start from
- Now: the m1 app in `app/` on GitHub `main` (run `git fetch origin` first and start from `origin/main`;
  a local `main` may be older and hold no app). It has identity, organizations, memberships, cases with `case.open` and
  `case.cancel`, the workflow engine, audit and outbox, demo clock, control tower, organization console,
  the "Hallmark" look with the "Vault" motion layer, 196 tests. All of it must keep working: the m1
  tests stay green; change an m1 test only where m2 changes the rule it tests, and say so.
- Keep the synthetic cast and names unchanged (design review, 3.2; `app/seed/cast.ts`). The lot and the
  quote figures are those of the design review, 3.2. They are synthetic, never market prices.
- The seed stays as in m1 (no case, no RFQ, no quotes): Ana creates them in the demo. The sample story
  of "Task" step 10 is played through the engine, not written into the seed.
- Suppliers get their case assignment when the request is published: one assignment per person of the
  invited organization whose membership holds `quote.submit` (Ben for B, Cara for C; never Bo, never Bea).
  Dev (D) is approved but not invited and sees nothing.
- Buyer sees quotes as they arrive (the design review's sketch, step 3). Sealed bids versus "as
  received" stays an open item (decision log, open checks); do not present it as decided.
- Stays open, never decided or shown as decided: pricing, any market price, commissions, legal
  obligations, launch jurisdictions. Keep the eight workspaces and 16 JARVIS specialists visible as
  planning targets on the public page; update only the "built / comes in" labels.

## Working means
1. **One command**, as in m1: `npm run demo` (port 3027) migrates, seeds and starts; reset restores the seed.
2. **Server and database enforce the rules.** Every write goes through `workflow.apply` in one
   transaction (lock, idempotency, visibility 404, version 409, permission 403, state and gates 409,
   input 422, change, recompute case status / responsible / next action / gaps / deadline, version + 1,
   audit event, outbox event). No route writes a business table. Buttons come from the same transition
   table (`can{}`). The database rules of the design review, 4.3, for `rfqs`, `invitations`, `quotes`,
   `quote_revisions` and `gaps` exist as constraints and triggers (approved organizations only, invite
   before the quote deadline, one invitation per supplier, one quote per invitation, immutable revisions,
   the revision window, units and decimal types, currency FK, a gap row per blank). Row-level security is
   the second layer: supplier rows only where `supplier_org_id = app.org_id` and the invitation is not revoked.
3. **Private by construction.** A supplier's pages, API answers, audit view and database role never
   contain another supplier's name, price, revision, gap or the invitation list. Hidden records return 404.
   The operator sees no price or term.
4. **Gates with their exact texts** (design review, 3.3): G-Eligibility ("Supplier organization not
   active", "Invitation revoked"), G-Window ("Quote deadline passed", "Decide-by passed"), G-Validity
   ("Validity ended at D2 12:00", with the real time), G-Currency ("Price basis differs from request", 422),
   G-Completeness (not a block: each blank of freight, insurance, tax becomes a gap; "3 gaps: freight,
   insurance, tax"). An expired quote is final (A15): "Quote expired". Gate refusals are 409, except
   G-Currency (422) and anything hidden (404). "Invitation revoked" is a label the buyer sees on that
   supplier's block; the supplier herself gets 404. "Decide-by passed" cannot be reached in m2 (it needs
   an open correction, m3): build the check, test it at engine level only if you can reach it, and say so.
   Allowed values: price basis "per fine gram" (the request's) and "per gross gram" (exists so that T23
   can be refused); freight an amount or blank; insurance "in freight", "included in price", "excluded"
   or blank; tax status "excluded", "included" or blank. Blank means not stated, never zero.
5. **Decimal and time.** No floats anywhere on the path of an amount, mass or fineness: `numeric` in the
   database, decimal strings in the API and the engine. Fine grams = gross × fineness / 1000 and goods
   total = unit price × fine grams, computed by the server, rounded half up to 3 and 2 places. All gates
   read `now_demo()`. Expiry is checked at use and by a sweep that runs inside the clock move.
   A quote expires when its current revision's "valid until" passes. A request expires when decide-by
   passes without a room, or when the quote deadline has passed and no current valid quote is left
   (design review, 4.2 and 4.4). With the sample figures: C r1 expires at D2 12:00, B r2 at D3 17:00, and
   then the request expires at D3 17:00, before decide-by.
6. **Tested with distinct synthetic people** on both databases (`npm test`, `npm run test:pg`); anything
   not run on one of them is reported as not run. Each success writes exactly one audit and one outbox
   event per action; each refusal writes one "denied" audit event. The sweep is the exception to "one":
   inside the clock move it writes one audit and one outbox event for each quote and each request it
   expires (`quote.expired`, `rfq.expired`), with the actor recorded as the system ("demo clock"), next to
   the clock move's own event. The sample-story loader runs each step as a normal action of that
   synthetic person, so each step writes its own events, marked as part of the demo sample.
7. **Nothing presented as real.** "SYNTHETIC DEMO" on every screen; every amount carries "SYN"; no
   notification is sent (the event catalogue's previews are not built in m2; say so on the screen that
   would show them).

## Design
- Look: keep the m1 look as it is on `main`: "Hallmark" (night charcoal and gold) with the "Vault" motion
  layer (decisions D-4, A36, A38). I asked for it to be bold, 3D and dynamic, with metal-only motifs, and
  not similar to my Diesel site. New screens use the existing parts (page head, ingot case header, ribbon,
  lifecycle rail, tiles, cards, tables, chips, timeline) and the same motion rules (decoration only, stops
  under reduced motion, never covers content).
- Follow the two sketches of the design review, 3.4:
  - **Request form (Ana)**: three groups Lot | Delivery | Invitations; "Fine g … (server)"; the list of
    approved supplier organizations with checkboxes ("approved orgs only"); "Preview as supplier: lot,
    delivery, deadlines. Never the invite list."; buttons "Save draft" and "Publish to 2 suppliers as
    Ardent Vale Bullion (A)" (the number follows the ticks). After publishing: the request is read-only,
    with the invitation list and each invitation's status, and "Revoke invitation" with a reason.
  - **Supplier quote (Ben, Cara)**: "From Ardent Vale Bullion · Gold bars 999.000 fine g · Region North ·
    SYN", the quote deadline with the hours left, price basis, unit price, "Goods total … SYN (server)",
    freight, insurance, tax status, valid until, the warning "will show as a GAP to the buyer" beside each
    blank, "Submit revision n as [organization (letter)]", "Withdraw quote as …", and the supplier's own
    history ("r1 D0 14:00 (50.10, freight 150.00) → superseded").
  - **Buyer's quotes panel (Ana)** on the case page: one block per supplier with its current revision,
    its history, its status and, for each blank, "GAP · not stated" with text and icon, not colour alone.
    No ranking, no "best", no total for a quote with gaps. The side-by-side comparison table comes in m3;
    say so.
- Ribbon: the deadline shows the quote deadline until it passes, then the decide-by time. Suppliers see
  their own wording: `Invited to quote · [name] (you) · Submit your quote` and `Quote under review ·
  Ana (buyer) · Waiting for the buyer`.
- Trade desk: suppliers now see the cases they are invited to. Control tower: deadline and gap count
  filled in; still no price or term.
- Public page: step labels "Request and invite" and "Quote in private" change to "Built (m2)"; the roadmap
  marks m2.
- Screen sizes to check: 1440 × 900 and 390 × 844 (phone: the three request groups stack Lot → Delivery →
  Invitations; the quote form is one column; tables become one card per row). Keyboard only, visible
  focus, labelled fields, zoom to 200 %.

## Light or dark
Dark only: the "Hallmark" night look (D-4).

## Not allowed yet
- Off until I say so in the chat: paid services, deployment, real customer data, outreach and live
  messaging (no email or notification is sent), billing, custody, trade execution, moving funds, real
  market prices. No tables, routes or buttons for orders, payments, title, custody, signatures or fees
  (gate G-Boundary). Shown at most as clearly labelled simulations.
- No secrets: only `.env.example`. All people, organizations, lots and prices are synthetic.
- Do not change `Precious-Metals-Global-Trading-2027/`. Flag a stale PDF; do not fix it.
- Do not start m3 (comparison snapshots, correction requests), m4 (room) or m5 (JARVIS).
- Stop when the job is checked and the final message is sent. Wait for my yes after I try it once on
  my PC. Do not commit to `main` before that.
- So that I can try it on my PC: when the checker has passed, commit the job to a review branch
  `m2-rfq-quotes` (same git name and email as earlier commits) and push only that branch. I run
  `git fetch` and `git switch m2-rfq-quotes` in my main folder (write this as step 0 of
  `app/SETUP-WINDOWS.md`). After my yes it goes to `main` as CLAUDE.md, 6 Repo, says.

## Where to work
As CLAUDE.md, 6 Repo, says. In a cloud session without a desktop worktree: work on the branch
`m2-rfq-quotes`, started from `main`.

## Output
- `app/`: the demo with m2. New migration `003_rfq_quotes` (up and down files) for `rfqs`, `invitations`,
  `quotes`, `quote_revisions`, `gaps`, their triggers and RLS policies. (m1 already has the organization
  status "approved" or "suspended" and the column `cases.deadline`; use them.)
- Engine actions (names are yours to settle; each is in the transition table, with its permission):
  save the request draft; publish the request with its invitations; invite one more approved supplier
  after publishing (only before the quote deadline; this is what T26 refuses after it); revoke an
  invitation (reason required); cancel a published request (the case becomes "Cancelled"); submit the first revision;
  submit a further revision; withdraw a quote; the expiry sweep (quote "expired", request "expired");
  suspend and reinstate a supplier organization (see "Claude decides"); the sample-story loader.
- `app/docs/api-contract.md` and `app/docs/data-model.md`: updated for m2 before the test writer starts.
- `app/SETUP-WINDOWS.md`: step 0 for the review branch, and the walkthrough of "Task" steps 1 to 10.
- `app/tests/` and `app/tests/RESULTS.md`: each test, on which database it ran, pass or fail, date.
- `decision-log.md`: new rows for this job (every new assumption with its source; open checks).
- Job folder `milestones/m2-rfq-quotes/` with a README.md that points back to this prompt file and holds
  the results (what is real, simulated, assumed, untested; rollback: run the down migration of 003 and
  revert the commits; the demo database can be reset).
- Tests of this job (design review, part 5.1; write each one out):
  - **T1 quote privacy (the m2 surfaces)**: with B and C quoted, Ben and Cara each see only their own
    quote on the trade desk, the case page, the API, direct links to the other's quote, revision or gap id
    (404), and the audit view (own organization's actions only). Bo and Dev: 404 everywhere, empty lists.
    The same at database level with RLS: a query as each organization returns 0 foreign rows. Priya: no
    price or term on any operator screen or in her database role. Not in m2 (no such surface yet, report
    as "not built"): search, notification previews, JARVIS, the room.
  - **T2 expired offers (the m2 part)**: C r1 current, clock moved to D2 12:01: the quote turns "expired";
    the case page and ribbon show "Validity ended at D2 12:00"; Cara's attempt to submit r2 → 409 "Quote
    expired". After D2 17:00 a free revision by Ben → 409 "Quote deadline passed". At D3 17:00 Ben's quote
    expires and, with no valid quote left, the request and the case become "Expired". In a second run where
    Ben's quote is valid until D5, the request expires at D4 17:00 (decide-by, no room). The `room.open`
    parts of T2 belong to m4.
  - **T3 revoked access**: (a) Ana revokes C's invitation: Cara's next request → 404; C's revisions stay
    in Ana's history, marked "Invitation revoked"; (b) Bea revokes Ben's membership: his next request →
    404 and his case assignment is revoked in the same step (this closes the m1 open check; rerun T22).
  - **T6 units**: 1,000.000 g × 999.0 ‰ = 999.000 fine g; gross 0 and fineness 0 and 1000.1 rejected (422,
    and by the database CHECK); goods totals of the quote table exact (50,049.90; 49,750.20; 49,650.30).
  - **T10 revision window**: before the quote deadline any number of revisions; each supersedes the last;
    after it, refused; revisions are immutable (UPDATE and DELETE refused by the database).
  - **T23** currency or price basis differs from the request → 422 "Price basis differs from request".
  - **T25** supplier organization suspended → its submit is refused with "Supplier organization not
    active", and its quote shows that reason to the buyer.
  - **T26 invite rules**: only approved organizations can be invited; one invitation per supplier; none
    after the quote deadline; D is never visible to B or C, and B and C never see each other's invitation.
  - **T13** extended: every m2 action has a generated "allowed" test for its role and a "denied" test for
    every other role; the buttons shown match `can{}`. **T14** extended: an injected failure in two m2
    actions (publish, submit) leaves nothing written. **T21** extended to the request form and the quote form.
  - Also: stale version → 409; idempotent publish and submit; each blank writes exactly one gap row and a
    later revision that fills it closes it; the gap count in the ribbon and the control tower is right.
- The final message to me: how to start it, the counts from "Done when", what ran on PGlite and on
  PostgreSQL, what is real, simulated, assumed or untested, what you chose yourself, and the link to
  `milestones/m2-rfq-quotes/README.md`.

## After my yes
- If I give feedback instead of a yes: change what I said, run the failing or changed tests and the
  checker again, and show me again.
- Files that go to GitHub: `app/` (without `node_modules/`, database files, `.env` or logs),
  `milestones/m2-rfq-quotes/`, this prompt file (moved into `milestones/m2-rfq-quotes/instruction.md` with
  a "Finished job" line at the top, "Result" and "What was decided" filled in), `CLAUDE.md` (the open-job
  line and the app's status line) and `decision-log.md`.
- As CLAUDE.md, 6 Repo, says.

## Done when
- All tests of this job (T1, T2, T3, T6, T10, T23, T25, T26, the extended T13, T14 and T21, and the extra
  checks in "Output") are written and pass on PGlite, together with all m1 tests, and the same suite passed
  on PostgreSQL or is reported "not run on PostgreSQL" with the reason. Counts: number of tests, passed,
  failed, not run, per database.
- `npm install` and `npm run demo` work from a fresh copy, and the checker walked "Task" steps 1 to 10 in
  a browser at 1440 × 900 and 390 × 844 without help.
- No business table is written outside `workflow.apply` (search the code: count of direct writes = 0,
  seed and migrations excepted).
- Not counted: anything of m3 to m6; they are not built.
- You checked the finished work yourself before showing it to me, and said what is confirmed, real,
  simulated, assumed or untested.
- I tried it once on my PC and gave my yes.

## Agents
You (the main session) build the app. You start two helpers. Only you edit the database schema, the
migrations, the workflow engine, the transition table, the permission rules, the shared layout and
`decision-log.md`. Two helpers never edit the same file.

Order: you read the sources and update `app/docs/api-contract.md` and `app/docs/data-model.md` first.
Then the test writer writes the acceptance tests while you build. Then you run all tests and fix.
Then the checker. Then you fix what it found, and the checker runs once more before you show me.

### 1. Test writer (one helper)
Start it as a general-purpose subagent. Write its prompt from
`.claude/skills/write-prompt-file/prompts/test-writer-prompt.md`: fill in its blanks, keep its fixed
instructions. After it returns, compare `git status --short -uall` before and after: the only new or
changed files that are not yours are in its folder.
- **Responsible for:** acceptance tests T1, T2, T3, T6, T10, T23, T25, T26, the m2 rows of T13 and T14 and
  the extra checks in "Output", from the API contract and the design review, not from your code.
- **Stops at:** its folder `app/tests/acceptance/` (new files named `m2-*.test.ts`; it may add to
  `helpers.ts` but not change what m1 tests use). It changes no other file and does not commit.
- **Returns:** the list of tests, which ones it could run and their results, and every place where the
  contract was unclear.
- **Must exist before it starts:** the updated `app/docs/api-contract.md` (routes, actions, the
  transition table, error texts, the test command and the fault-injection switch), the seed list of people.
- **Can run alongside:** you building the app (it does not start the server on port 3027).

### 2. Checker (one helper, two rounds at most)
Start it as a general-purpose subagent. Write its prompt from
`.claude/skills/write-prompt-file/prompts/checker-prompt.md`: fill in its blanks, keep its fixed
instructions. It did not build the app. After it returns, `git status --short` must be the same as before.
- **Responsible for:** the checks in "Done when" (all except my yes), T21 by hand, walking "Task" steps 1
  to 10 at both screen sizes, and looking at its own screenshots for the design rules in "Design". Its
  check counts as yours; its counts go into your final message and later into "Result".
- **Stops at:** its report. It fixes nothing and commits nothing.
- **Returns:** yes or no for each check, each problem with where it is (screen, route or test), and every
  place where something is shown as real that is simulated.
- **Must exist before it starts:** the finished app, `app/SETUP-WINDOWS.md`, all tests passing for you.
- **Browser:** the built-in browser pane on localhost if it can reach the app. In a cloud session where
  the pane cannot reach it, the checker uses headless Chromium with Playwright on localhost instead; that
  counts for "Done when", and the report says which one was used. Never my Chrome.
- **Fresh copy:** if the job is not pushed yet, the checker copies the files
  `git ls-files -co --exclude-standard` lists into a new temporary folder (no `node_modules/`, no database
  files) and runs `npm install` and `npm run demo` there; if the review branch is pushed, it clones that.
- **Can run alongside:** nothing that changes the app.
- If setup fails for the checker, fix the setup file first; that counts as a finding.
  After the second round, show me the work anyway and list what is still open.

## Claude decides
- Names of actions, routes, tables' extra columns and files; the form field formats (times are entered
  as demo days and hours, such as "D2 17:00").
- How a supplier organization becomes "suspended" for T25: the design review names the gate but no screen.
  Proposed: a platform grant for the platform review team or the operator, on a minimal list of
  organizations. Choose the smallest thing that makes T25 real, and log it as a new assumption.
- The sample-story loader of "Task" step 10: how it plays steps 2 to 5 through the engine as the
  synthetic people (moving the clock to each step's time), and how its events are marked. It runs only
  on a fresh or reset demo (no case yet, clock before D0 14:00), because the clock never moves back
  (A23); otherwise the button says "Reset the demo first".
- What a supplier sees after its invitation is revoked or its quote withdrawn or expired, where the design
  review is silent (for a revoked invitation: 404, as T3 says).
- Whether a published request can be edited: the design review says a material change supersedes the
  version (`rfq.superseded`). If you do not build supersede in m2, say so on the screen and in the report.
- Never: pricing, commissions, legal obligations, jurisdictions, sealed bids versus as received, the final
  roles of the eight workspaces and 16 JARVIS specialists. List what you chose in your final message.

<!-- Leave the two headings below empty. Claude fills them in after my yes,
     so a fresh session can see from this file alone that the work is done. -->

## Result
- `app/`: m2 on top of m1: migration `003_rfq_quotes`, the request draft and publish, invitations, private quotes with
  immutable revisions, gap rows, the revision window, revoke, withdraw, expiry by the demo clock, organization suspend
  and reinstate, the sample story. Every write goes through `workflow.apply`.
- Tests (`app/tests/RESULTS.md`): at the end of m2 (5 Dec 2026) PGlite 692 / 692 plus T21 5 / 5; PostgreSQL 16 692 / 692.
  With m3 on top (7 Dec 2026): 949 / 949 on both, T21 7 / 7. All runs in the Claude cloud session (Linux).
- Helpers: the test writer wrote 494 acceptance tests from the contract; 2 found real faults (a goods total rounding to
  0.00 answered 500; `can.invite` true after the deadline), both fixed. The checker walked Task 1–10 from a fresh copy at
  1440 × 900 and 390 × 844 with headless Chromium; its small points were fixed. A second checker round was replaced by
  the main session's own full rerun.
- Left open from the checker: the sticky header is tall on a phone and at 200 % zoom; cards fade in on scroll; the
  per-step "sample" mark is in the database, not on a screen.
- Untested: anything of m2 on the owner's Windows PC (no try was reported before the yes); PostgreSQL on Windows.
- Done in a cloud session. Review branch `m2-rfq-quotes` (… 4976352) pushed before the yes; saved to `main` after it,
  together with m3.

## What was decided
- The owner said "yes" on 7 Dec 2026, 09:48 (Amsterdam), in answer to the m3 report, which said that one try covers
  both steps and that step two still waited for the yes. Read as the yes on m2 and m3 (H-6). The owner did not say
  whether the demo was tried on the PC.
- New assumptions A39–A52 in `decision-log.md`.
- Still open, not decided: pricing, commissions, legal obligations, launch jurisdictions, sealed bids versus "as
  received", final roles of the eight workspaces and 16 JARVIS specialists.
- Next: m3 "Compare and correct" was already built on the owner's "go" (see `milestones/m3-compare-correct/`).
