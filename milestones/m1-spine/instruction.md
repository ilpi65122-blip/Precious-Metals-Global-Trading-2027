> **Finished job** (5 December 2026). The m1 Spine demo was tried once on the owner's Windows PC and approved; saved to `main`.

# Instruction: Job m1, "Spine" (a build: the first code of the local demo)

Read this file first. You are a new Claude session. You have not seen the chat
that wrote this file. Follow CLAUDE.md for who does what, and
`Precious-Metals-Global-Trading-2027/CLAUDE.md` for the project's working instructions.

## Task
Build the spine of the local synthetic demo: the part every later job stands on. This is a build,
the first row ("m1 Spine") of the build plan in the approved design review
(`milestones/m0-demo-design/DESIGN-REVIEW.md`, part 5), which covers `BLUEPRINT.md`, chapter 9,
Phase 0 and the identity part of Phase 1.

At the end, on my Windows PC, I can do this:
1. Start the demo with one command and open it in a browser on localhost.
2. See the public page with the sunset image, "Request access" (sends nothing) and "Sign in".
3. Sign in by picking a synthetic person from a list (no passwords).
4. As Ana Buyer, see the empty trade desk, open a draft case (`PMGT-2027-001`) and see its ribbon
   (Draft · Ana · "Publish request (comes in m2)" · v1). Open a second case and cancel it: its ribbon
   changes to Cancelled · v2. The first case stays in Draft for the next steps.
5. As Ben, Bo or Dev, see "No cases"; opening Ana's case by its address gives "not found" (404).
6. As Bea Admin (org admin of Quillstone Refining, B), revoke Ben's membership with a reason.
   Ben's next click takes him to the sign-in page with "Your access has ended." and shows no data.
7. As Priya Ops, see the control tower with case metadata only (no terms or notes).
8. As Priya Ops, move the demo clock forward and reset the demo to the seed.

Every change in steps 4, 6 and 8 goes through the one workflow engine (design review, 3.1), except
the reset (see "Working means", 1).
Requests for quotation, quotes, comparison, the room and JARVIS are later jobs (m2 to m5).
Work on your own without stopping to ask, until the stop point in "Not allowed yet".
Anything not decided here: you decide, and note it in your final message.

## Sources
Read in this order:
1. `Precious-Metals-Global-Trading-2027/BLUEPRINT.md`, chapter 1 (evidence status: what is confirmed).
   Then chapters 3 (permissions), 5 (architecture and reliability: 404, 409, 422, one transaction),
   6 (data model), 8 (design, palette, public site) and 9 (Phase 0 and 1). The rest once, quickly.
2. `Precious-Metals-Global-Trading-2027/CLAUDE.md`: the working rules (synthetic only, decision log,
   "for each increment describe the user journey, permissions, data changes, failure states, tests and
   rollback", "check tenant isolation, revocation, audit and decimal units").
3. `milestones/m0-demo-design/DESIGN-REVIEW.md` (v2, approved on 5 Dec 2026): **the design to follow.**
   For m1 the parts that matter are: 3.1 (case spine and engine rule), 3.2 (cast), 3.3 (gates: build the
   structure, the gates themselves come in m2 to m4), 3.4 (public page, trade desk and control tower
   sketches), 4.1 (permissions), 4.2 (case status table), 4.3 (database rules), 4.4 (event catalogue),
   part 5 (build plan row m1 and tests T5, T13, T14, T21, T22), part 6 (workspaces), A2, A7, A9, A10,
   A16, A17, A18.
4. `decision-log.md`: my decisions D-1 to D-3 and the open items. D-3 means: reuse only the stack and
   patterns of my Diesel project, write fresh code, copy no Diesel modules, data or parties.
5. `Precious-Metals-Global-Trading-2027/Assets/sunset-waterfront.png` and `Assets/README.md`: the
   only image, for the public page only.

Source for rules: 1 and 2. Source for design and synthetic data: 3. When 3 and `BLUEPRINT.md` differ,
the design review wins for the demo (it was approved later); note the difference in your report.
Ignore for this job: `References/*.pdf` (snapshots that match `BLUEPRINT.md`), `INITIAL-PROMPT.txt`,
`harness-notes.md`, the Diesel repo.

## Can Claude open them?
- All the files above are in this repo. Read the design review in parts (about 620 lines).
- Do not open the ChatGPT link in the source `README.md`: it needs my sign-in. The original images and
  PDFs are lost (source `README.md`, "Missing sources"); do not recreate them.
- On my PC: Node.js and PostgreSQL are planned (CLAUDE.md, 1 Systems) but not checked. Write the setup
  file so that it starts with how to check them (`node -v`, `psql --version`) and works with Node.js
  alone: the default database is PGlite, inside the app, with nothing to install.
- In your own session: if PostgreSQL cannot run where you work, run the PostgreSQL tests only where
  you can, and report the rest as "not run on PostgreSQL". Never write that they passed.
- If `BLUEPRINT.md`, the source `CLAUDE.md` or the design review cannot be read, stop and tell me.

## Start from
- Now: no code. The approved design review, the decision log, and an empty `app/` (it does not exist yet).
- Keep the synthetic cast and names of the design review, 3.2, unchanged: Ana Buyer, Ardent Vale
  Bullion (A); Ben Seller and Bo Finance, Quillstone Refining (B); Cara Seller, Velmora Metals (C);
  Dev Outsider, Tessaro Trading (D); Priya Ops, Platform team; Rui and Rhea, Platform review team
  (seeded, no screens yet). Add one person the review needs but does not name: **Bea Admin,
  Quillstone Refining (B), org admin** with the membership permission `members.revoke`. Write her into
  `decision-log.md` as a new assumption.
- The case: `PMGT-2027-001` is not in the seed. Ana opens it with a new engine action `case.open`
  (membership permission `rfq.create`), which creates the case in status "Draft" with her buyer
  assignment in the same transaction (design review, 4.3). It holds no request terms yet (m2 adds
  them). Ana may also cancel a case in Draft (`case.cancel`, status "Cancelled", final). In m1 a Draft
  case shows the next action "Publish request (comes in m2)" as text, with no button (`can{}` has no
  publish yet). Case IDs follow 'PMGT-2027-NNN'.
- Two more new assumptions of this job: Priya's platform grant `demo.control` lets her move the clock
  and reset the demo (everyone else is denied); Rui and Rhea are in the sign-in list and see "Nothing
  here yet: the review queue comes later."
- Write all of these into `decision-log.md` as new assumptions: Bea Admin, `case.open`, `case.cancel`,
  `demo.control`, the Rui and Rhea placeholder, and any other choice you make.
- Lot RFQ-0001, the quotes and the prices of the design review are for m2 and later: do not seed them.
- Stays open, never decided or shown as decided: pricing, any market price, commissions, legal
  obligations (including any effect of "Open discussion"), launch jurisdictions.
- Keep visible as planning targets: the eight workspaces and the 16 JARVIS specialists (design review,
  part 6). In m1 the app has only the Buyer desk (empty), Supplier desk (empty), a minimal Organization
  console (member list and revoke) and a minimal Operations desk (control tower). Others: not built.

## Working means
1. **One command.** On a clean Windows PC with Node.js, after `npm install` in `app/`, one command
   (`npm run demo`) creates the database if needed, applies the migrations, seeds it, and starts the
   server on `http://localhost:3000`. `npm run demo:reset` (and a button on the demo panel) restores
   the seed. Reset drops and rebuilds the database from the migrations and the seed, so the audit
   history does not survive a reset; it is the only change that does not go through the engine, and it
   is allowed only in the demo (Priya's button, or the command on my PC).
2. **Server and database enforce the rules.** Every write goes through
   `workflow.apply(caseId, action, actor, expectedVersion, payload)` in one transaction (lock the case
   row `FOR UPDATE`, version check 409, permission and gates, write, recompute status / responsible /
   next action / gaps, bump the version, audit event and outbox event; commit or nothing). No route
   writes a business table directly. Actions without a case (`membership.revoke`, `clock.advance`)
   go through the same engine with no case: it locks the target row (the membership or the demo clock)
   instead of a case row, and writes the audit and outbox events with an empty case and case version.
   The buttons a person sees come from the same transition table
   (`can{}`). Row-level security with `app.user_id` / `app.org_id` is a second layer. Hidden records
   return 404, a stale version 409, invalid input 422.
3. **Tested with distinct synthetic people.** Tests sign in as buyer (Ana), supplier (Ben),
   outsider (Dev), unassigned member (Bo), org admin (Bea), operator (Priya) and a revoked member (Ben
   after Bea revokes him). Each test uses the HTTP routes or the engine, not hand-written SQL, except
   where it checks the database layer (RLS, immutable audit).
4. **Both databases.** The full test suite passes on PGlite (`npm test`) and on PostgreSQL
   (`npm run test:pg` with `DATABASE_URL`). Anything not run on one of them is reported as not run.
5. **Audit and outbox are complete.** Each successful action writes exactly one audit event (who,
   what, before and after, reason) and one outbox event (seq, type, case version). Each denied action
   writes an audit event with result "denied". The database refuses UPDATE and DELETE on
   `audit_events`.
6. **Decimal and time.** No floats for amounts or units (none are stored yet; the column types of the
   design review, 4.3, are set up in m2). All gates and timestamps read the demo clock `now_demo()`.
7. **Nothing presented as real** unless it is database-backed and tested. "Request access" sends
   nothing and says so. Every screen says "SYNTHETIC DEMO".

## Design
- Follow `BLUEPRINT.md`, chapter 8, and the sketches in the design review, 3.4:
  - Palette: charcoal `#17222A` (text, header), ivory `#FAF8F3` (background), brass `#AA7834` (accents,
    focus ring). Tabular numerals. Text beside every status colour, never colour alone.
  - Header on every working screen: `SYNTHETIC DEMO · [person] · [organization (letter)]` and, on the
    right, `Clock D[n] HH:MM`.
  - Case ribbon on every case screen:
    `PMGT-2027-001 · status · responsible · next action · deadline · v[version] · gaps [n]`.
    In m1 "deadline" shows "—" and gaps show 0.
  - Public page: a small "SYNTHETIC DEMO" marker in the top bar, the sunset image (copied from `Assets/sunset-waterfront.png` into the app, the source
    file unchanged), the sentence "A proposed wholesale quotation service for invited bullion buyers and
    suppliers. Demo with synthetic data.", links How it works · Eligibility · Service boundaries ·
    Contact (short placeholder sections, no legal conclusions), and the caption "Illustration only. Not
    inventory, not a supplier, not an office." The image is on the public page only. No volumes, logos,
    tickers or trust badges.
  - Sign-in page: a list of the synthetic people with their organization and role, and the line "No
    passwords: this is a synthetic demo." The active organization is always visible.
  - Trade desk (Ana): table Case | Status | Responsible | Next action | Gaps, and an "Open a new case"
    button only for people whose membership has `rfq.create`. Everyone without a case sees "No cases".
  - Control tower (Priya): Case | Status | Responsible | Deadline | Gaps | Stalled ("Stalled" = the
    next action has not changed for more than 24 demo hours), a demo panel (clock, reset), a "Denied requests"
    count with a link to audit metadata, and the note "No prices, terms, notes or messages here."
    JARVIS lines show "not built yet (m5)".
  - Organization console (Bea): members of her own organization with a "Revoke" button and a reason field.
- Screen sizes to check: 1440 × 900 and 390 × 844 (phone: tables become one card per row, same field
  order). Keyboard only, visible focus, labelled fields, zoom to 200 %.

## Light or dark
Light only (design review, A9). A restyle can come later.

## Not allowed yet
- Off until I say so in the chat: paid services, deployment, real customer data, outreach and live
  messaging (no email is sent; "Request access" sends nothing), billing, custody, trade execution,
  moving funds, real market prices. No tables, routes or buttons for orders, payments, title, custody,
  signatures or fees (gate G-Boundary). Shown at most as clearly labelled simulations.
- No secrets: only `.env.example`. No real passwords, keys, bank or card numbers. All people,
  organizations and data are synthetic.
- Do not change `Precious-Metals-Global-Trading-2027/` (copy the image, do not move it). Flag a stale
  PDF; do not fix it.
- Do not start m2 (requests, invitations, quotes).
- Stop when the job is checked and the final message is sent. Wait for my yes after I try it once on
  my PC. Do not commit to `main` before that.
- So that I can try it on my PC: when the checker has passed, commit the job to a review branch
  `m1-spine` (same git name and email as earlier commits) and push only that branch. I run
  `git fetch` and `git switch m1-spine` in my main folder (write this as step 0 of
  `app/SETUP-WINDOWS.md`). After my yes it goes to `main` as CLAUDE.md, 6 Repo, says.

## Where to work
As CLAUDE.md, 6 Repo, says.

## Output
- `app/`: the demo. Node.js and TypeScript, Fastify, server-rendered pages, plain SQL migrations
  (each with an up and a down file), Vitest; PGlite by default, PostgreSQL when `DATABASE_URL` is set
  (design review, A10; decision D-3).
- `app/SETUP-WINDOWS.md`: for me, step by step in PowerShell: check Node.js, `npm install`,
  `npm run demo`, open the browser, the walkthrough of "Task" steps 1 to 8, reset, how to run the tests
  on PGlite and on PostgreSQL, how to stop, and what to do if port 3000 is taken.
- `app/.env.example`: `DATABASE_URL` (empty), `PORT=3000`, no secrets.
- `app/migrations/`, `app/seed/` (the cast above, all four trading organizations approved; the platform
  organization for Priya, Rui and Rhea), `app/docs/api-contract.md` (routes, actions, the transition
  table, who may do what) and `app/docs/data-model.md`.
- `app/tests/`: the m1 tests (below) and `app/tests/RESULTS.md`: each test, on which database it ran,
  pass or fail, date.
- `decision-log.md`: new rows for this job (new assumptions: Bea Admin, `case.open`, anything else you
  chose; open checks).
- Job folder `milestones/m1-spine/` with a README.md that points back to this prompt file and holds the
  results (what is real, simulated, assumed, untested; rollback: drop the database and revert the commit).
- Tests of this job (design review, part 5; write each one out in `app/tests/`):
  - **T5** outsider and unassigned member isolation: Dev (D) and Bo (B, no assignment) and Ben (no
    assignment yet) get "No cases" and 404 on `PMGT-2027-001`, its audit and its events; a database
    query as each of their organizations returns 0 rows of the case (RLS).
  - **T13** transition table: every action of m1 (`case.open`, `case.cancel` from Draft,
    `membership.revoke`, `clock.advance`, `demo.reset`, and any other you add) has a generated "allowed"
    test for its role and a "denied" test for every other role; the buttons shown match `can{}`.
  - **T14** atomicity: a failure injected after the change and before the outbox write leaves nothing
    written (no case change, no audit, no outbox, version unchanged).
  - **T21** accessibility (you write it, as a Playwright browser test on localhost, run on PGlite; the
    browser download stays optional so `npm install` on Windows needs nothing extra; the checker also
    checks it by hand): keyboard only through sign-in, desk, case, console and tower; visible focus;
    labelled fields; usable at 390 px wide.
  - **T22** revocation mid-session: Bea revokes Ben; Ben's next page request goes to the sign-in page
    with "Your access has ended.", his next case or API request returns 404, and no data is returned; Bea cannot revoke a member of another organization (404).
  - Also: `demo.control` is the only way to move the clock (others denied, in T13); stale version → 409 with nothing written; same idempotency key and payload returns the stored
    result, a different payload → 409; audit rows cannot be updated or deleted; Priya's database role
    reads only `case_metadata` and `audit_metadata`.
- The final message to me: how to start it (the commands), the counts from "Done when", what ran on
  PGlite and on PostgreSQL, what is real, simulated, assumed or untested, what you chose yourself, and
  the link to `milestones/m1-spine/README.md`.

## After my yes
- If I give feedback instead of a yes: change what I said, run the failing or changed tests and the
  checker again, and show me again.
- Files that go to GitHub: `app/` (without `node_modules/`, database files, `.env` or logs),
  `milestones/m1-spine/`, this prompt file (moved into `milestones/m1-spine/instruction.md` with a
  "Finished job" line at the top, "Result" and "What was decided" filled in), and `decision-log.md`.
- As CLAUDE.md, 6 Repo, says.

## Done when
- All 5 tests of this job (T5, T13, T14, T21, T22) and the extra checks in "Output" are written and
  pass on PGlite, and the same suite passed on PostgreSQL or is reported "not run on PostgreSQL" with
  the reason. Counts: number of tests, passed, failed, not run, per database.
- `npm install` and `npm run demo` work from a fresh copy (see "Agents", Checker), and the checker walked "Task" steps 1 to 8
  in a browser at 1440 × 900 and 390 × 844 without help.
- No business table is written outside `workflow.apply` (search the code: count of direct writes = 0,
  seed and migrations excepted).
- Not counted: anything of m2 to m6 (requests, quotes, comparison, room, JARVIS); they are not built.
- You checked the finished work yourself before showing it to me, and said what is confirmed, real,
  simulated, assumed or untested.
- I tried it once on my PC and gave my yes.

## Agents
You (the main session) build the app. You start two helpers. Only you edit the database schema,
the migrations, the workflow engine, the transition table, the permission rules, the shared layout and
`decision-log.md`. Two helpers never edit the same file.

Order: you read the sources and write `app/docs/api-contract.md` and `app/docs/data-model.md` first.
Then the test writer writes the acceptance tests while you build. Then you run all tests and fix.
Then the checker. Then you fix what it found, and the checker runs once more before you show me.

### 1. Test writer (one helper)
Start it as a general-purpose subagent. Write its prompt from
`.claude/skills/write-prompt-file/prompts/test-writer-prompt.md`: fill in its blanks, keep its fixed
instructions. After it returns, compare the list of changed files (`git status --short -uall`) before and after:
the only new or changed files that are not yours are in its folder.
- **Responsible for:** acceptance tests T5, T13, T14, T22 and the extra checks in "Output", from the
  API contract and the design review, not from your code.
- **Stops at:** its folder `app/tests/acceptance/`. It changes no other file, does not commit.
- **Returns:** the list of tests, which ones it could run and their results, and every place where
  the contract was unclear.
- **Must exist before it starts:** `app/docs/api-contract.md` (including the test command,
  `npm test`, and the test-only fault-injection switch T14 needs, which is off outside tests), the seed
  list of people, and the test setup in `app/` (package file and Vitest config).
- **Can run alongside:** you building the app (it does not start the server on port 3000).

### 2. Checker (one helper, two rounds at most)
Start it as a general-purpose subagent. Write its prompt from
`.claude/skills/write-prompt-file/prompts/checker-prompt.md`: fill in its blanks, keep its fixed
instructions. It did not build the app. After it returns, `git status --short` must be the same as before.
- **Responsible for:** the checks in "Done when" (all except my yes), T21 by hand, and walking "Task" steps 1
  to 8 in the built-in browser pane on localhost at both screen sizes. Its check counts as yours; its
  counts go into your final message and later into "Result". It cannot judge my yes.
- **Stops at:** its report. It fixes nothing and commits nothing.
- **Returns:** yes or no for each check, each problem with where it is (screen, route or test), and
  every place where something is shown as real that is simulated.
- **Must exist before it starts:** the finished app, `app/SETUP-WINDOWS.md`, all tests passing for you.
- **Browser:** the built-in browser pane on localhost if it can reach the app. If the job runs in a
  cloud session where the pane cannot reach it, the checker uses headless Chromium with Playwright on
  localhost instead; that counts for "Done when", and the report says which one was used. Never my Chrome.
- **Fresh clone:** nothing is committed before my yes, so the checker makes a fresh copy instead: it
  copies the files `git ls-files -co --exclude-standard` lists into a new temporary folder (no
  `node_modules/`, no database files) and runs `npm install` and `npm run demo` there.
- **Can run alongside:** nothing that changes the app.
- If setup fails for the checker, fix the setup file first; that counts as a finding.
  After the second round, show me the work anyway and list what is still open.

## Claude decides
- Libraries inside the stack (for example the PGlite and PostgreSQL drivers, the template engine),
  the folder layout inside `app/`, the names of routes and files, and how the persona switcher keeps
  the chosen person (a signed cookie with a generated local secret is fine; no passwords).
- The exact seed values for the cast's memberships and permissions, following the design review, 4.1
  and 4.3; the demo clock's start (D0 09:00).
- Extra m1 actions beyond those named here, if the engine needs them; each gets its tests (T13).
- Never: pricing, commissions, legal obligations, jurisdictions, the final roles of the eight workspaces
  and 16 JARVIS specialists. List what you chose in your final message.

<!-- Leave the two headings below empty. Claude fills them in after my yes,
     so a fresh session can see from this file alone that the work is done. -->

## Result
- `app/`: the m1 demo (Node.js + TypeScript, Fastify, server-rendered pages, plain SQL up/down migrations, PGlite by default,
  PostgreSQL via `DATABASE_URL`). One workflow engine (`app/src/engine/workflow.ts`); routes never write business tables
  (static scan: 0 direct writes outside the engine). RLS roles `pmgt_app` / `pmgt_operator` as the second layer.
- Tests (`app/tests/RESULTS.md`): PGlite 199 / 199 passed (T5 44, T13 90, T14 9, T22 14, extra checks 38, smoke 1, T21 3);
  PostgreSQL 16: 196 / 196 passed, T21 not run on PostgreSQL (it tests the screens). All runs in the Claude cloud session (Linux).
- Helpers: the test writer wrote the 195 acceptance tests from the contract; its first run found one bug (clock hours given as text),
  fixed. The checker ran twice from a fresh copy with headless Chromium (the built-in pane cannot reach a cloud session's
  localhost), walked Task 1–8 at 1440 × 900 and 390 × 844 and T21 by hand. Round 1 found one setup problem (a second
  `npm run demo` could damage `app/.pglite`), fixed with a port check and a lock file; round 2 found nothing blocking.
- The owner's try on the Windows PC (5 Dec 2026): `npm install` and `npm run demo` worked, on port 3001 because the Diesel demo
  holds port 3000; the owner wrote "it opened". The owner did not report walking steps 1–8 one by one.
- After the owner's feedback ("the design is very basic", then "like Diesel but more unique", then "not too similar to Diesel")
  the look was redone on the same branch: "Hallmark" (dark charcoal and gold) plus the "Vault" motion layer
  (`app/public/vault.css`, `app/public/light.js`): turning vault dial, gold dust, framed hero picture with nothing on top,
  hallmark punches, swinging assay tag, turning 3D bar, exploded quote, the pour. Decoration only; stops under reduced motion.
  The default port became 3027. A third checker round (fresh clone, all nine people, both sizes) found one phone defect
  (sideways scroll on the audit page), fixed. Final counts: PGlite 196 / 196, PostgreSQL 16 196 / 196, T21 3 / 3.
- Untested: the new look on Windows (the owner saw screenshots and an earlier version; the Bahnschrift headline face was not
  seen in the cloud); the tests on Windows; PostgreSQL on Windows.
- Done in a cloud session, not a desktop worktree. Review branch `m1-spine` (f7d55c3 … 94a3482) pushed before the yes; saved to `main` after it.

## What was decided
- The owner approved m1 on 5 Dec 2026, 21:07 ("Save m1 with the new look to main, and build m2 on top and continue"),
  after "it opened" and "continue finishing" at 13:12–13:13 and the redesign rounds.
- Owner decisions D-4 (bolder look) and D-5 (keep building alongside the design); assumptions A36 (Hallmark), A37 (port 3027), A38 (Vault motion).
- New assumptions A20–A35 in `decision-log.md` (Bea Admin, `case.open`, `case.cancel`, `demo.control`, Rui/Rhea placeholder,
  status codes 403/404, revocation ends assignments, refused reads audited, reset audit event, clock epoch, roles, session cookie,
  libraries, ribbon wording). Open checks added for m2 (assignment revocation visible), CSRF before any non-local use, and Windows test runs.
- Still open, not decided: pricing, commissions, legal obligations, launch jurisdictions, final roles of the eight workspaces
  and 16 JARVIS specialists.
- Next job (owner's choice): m2 "RFQ and quotes" from the build plan, prompt file via `/write-prompt-file`.
