> **Finished job** (5 December 2026). Design review version 2 approved by the owner and saved to `main`.

# Instruction: Job m0, design review of the first local demo (no code)

Read this file first. You are a new Claude session. You have not seen the chat
that wrote this file. Follow CLAUDE.md for who does what, and
`Precious-Metals-Global-Trading-2027/CLAUDE.md` for the project's working instructions.

## Task
Precious Metals Global Trading 2027 is a proposed precious metals marketplace with a JARVIS AI
assistant. Help me turn it into a working product, starting with the **design** of a local demo.
Work in English. This job is the design review only: no application code.

Design one complete example with a fictional buyer, two suppliers and a simulated gold bar lot:
1. The buyer creates a request for quotation (RFQ) and invites both suppliers.
2. Each supplier submits a private quote and can see only their own offer.
3. The buyer compares the quotes. Show what happens when one supplier leaves freight costs unspecified.
4. JARVIS explains the differences, cites the quote revisions and flags missing information.
5. The buyer selects one quote to open a private discussion room. This step must not execute a trade or move funds.

This carries out `Precious-Metals-Global-Trading-2027/INITIAL-PROMPT.txt` with the steps above.
In `BLUEPRINT.md`, chapter 9, it is the design for Phase 1 and the RFQ-to-room part of Phase 2.
Scope of the demo being designed:
- In: invitations, immutable quote revisions, expiry and withdrawal, the comparison, the simulated
  JARVIS explanation, opening one discussion room, revocation, and an audit entry for each action.
- Organization review is mocked: A, B, C and D start as already approved (chapter 9, Phase 0,
  "mock review outcomes"). The review queue and the two reviewers appear in the tables as "later".
- Later, not in this demo: file sharing and scanning, exports, room milestones, disputes and holds
  (the rest of Phase 2). Name them in the build plan as later steps.
- JARVIS in the demo is **simulated**: the server calculates the comparison and a fixed, rule-based
  text explains it, cites the quote revisions and flags the missing freight, labelled "Simulated JARVIS".
  No AI model is called (that would be a paid service). This brings a Phase 3 item forward as a
  simulation: list it as a new assumption.
- Chapter 9, Phase 0, asks to resolve customer, product and jurisdiction first, but also allows a local
  synthetic demo to go ahead. The demo goes ahead; jurisdictions stay open.
Building the demo is a later job, after my feedback.
Work on your own without stopping to ask, until the stop point in "Not allowed yet".
Anything not decided here: you decide, and note it in your final message.

## Sources
All in `Precious-Metals-Global-Trading-2027/` (paths below start there). Read them in this order:
- `README.md`: what the package is and which sources are missing. Source for "missing evidence".
- `CLAUDE.md`: the project's working instructions. `CLAUDE-PROJECT-INSTRUCTIONS.txt` is the same
  text: apply it once. (It also loads through the top CLAUDE.md.)
- `BLUEPRINT.md`: the editable master specification. Read chapter 1 first: it separates what I
  confirmed from the earlier assistant outline and the proposals. Source for rules, workspaces,
  JARVIS specialists, workflow states, database, design and build order.
- `INITIAL-PROMPT.txt`: the first assignment. "Task" above says how to carry it out.
- `References/Blueprint.pdf` and `References/Launch-review.pdf`: PDF snapshots of the same material.
  If one differs from `BLUEPRINT.md`, flag the difference and use `BLUEPRINT.md`. (A first look on
  4 December 2026 found them matching chapters 1–10 and 10; the readers confirm it.)
- `Assets/README.md` and `Assets/sunset-waterfront.png`: where the image comes from. Use it as a
  visual reference for the public site only, never on working screens.

## Can Claude open them?
Yes for every file above: they are all in this repo. You read the Markdown and text files yourself;
the two PDFs go to the source readers ("Agents").
Not available, and not to be opened: the original ChatGPT conversation linked in `README.md`
(it needs my sign-in; do not try it in any browser), earlier business decisions, and the original
metals images and PDFs (lost). List them briefly as files you cannot access, go on with the
available material, and flag every gap that affects the design.
If `BLUEPRINT.md` or `CLAUDE.md` is missing or unreadable, stop and tell me which one. Any other
missing or unreadable file: go on and say so in the review and your final message.
Nothing needs to be installed for this job: it writes Markdown only.

## Start from
- Nothing is built. There is no `app/` folder and none is made in this job.
- Keep the source folder `Precious-Metals-Global-Trading-2027/` exactly as it is. If a PDF is stale,
  flag it in the review; do not edit it or the Markdown.
- `decision-log.md` holds the harness decisions so far. Add this job's items to it (see "Output").
- Keep visible as planning targets, without treating their roles as settled: the **eight workspaces**
  (`BLUEPRINT.md`, chapter 3) and the **16 JARVIS specialists** (chapter 7). Recommend which ones the
  first demo actually needs, and say why the others can wait.
- Leave open, never decide or invent: pricing, commissions, legal obligations, launch jurisdictions.
  Store them as open, as chapter 2 says (unset fees are null).
- Synthetic example: use the people and organizations of chapter 9, Phase 1 (buyer A, sellers B and C,
  outsider D, two independent reviewers). Give them fictional names marked "synthetic". The lot is the
  chapter 6 example: 1,000 g gross at 999 fineness (999 fine grams), one currency, one delivery region.
  Quote prices are synthetic and labelled so; never a real or current market price.

## A complete design review means
In `milestones/m0-demo-design/DESIGN-REVIEW.md`, in this order:
1. Files you could not access, in a few lines, and every gap that affects the design.
2. A short **evidence table** with five groups: confirmed requirements (chapter 1), earlier assistant
   suggestions (chapter 1's outline), proposals (`BLUEPRINT.md` chapters 2–10), new assumptions (yours,
   made in this review) and missing evidence. Each row cites its
   source (file and chapter, or "this review").
3. **Screen sketches** (simple text boxes are enough) for the buyer, each supplier and the discussion
   room, for the five steps in "Task", plus one small sketch of the public page (image, Request access,
   Sign in). Outsider D needs no sketch; D appears in the permissions table and the tests. Each sketch shows what that person can see and do, and what is
   hidden from them. Include the comparison with freight left unspecified, and the JARVIS explanation
   with its citations to quote revisions and its flags for missing information.
4. A **permissions table** (role or organization × resource × action, deny by default), the **workflow
   states** with their allowed transitions for the RFQ, invitation, quote revision and room, and the
   **database rules** that enforce them (unique keys, foreign keys, checks, row policies, the one
   transaction for opening a room).
5. An **ordered build plan** for the demo. For each step, as the source `CLAUDE.md` asks: the user
   journey, permissions, data changes, failure states, tests and rollback. At least these four tests,
   each written so it can later be automated: quote privacy (B cannot see C anywhere in the demo: list,
   search, direct link, notification preview, JARVIS answer, audit view; and D sees nothing), expired
   offers (an expired quote cannot be selected or revised), revoked access (a revoked supplier or room
   participant is refused on the next request), and duplicate room creation (two selections at once,
   and a retry, give exactly one room).
6. The eight workspaces and 16 JARVIS specialists, each marked "needed for the first demo" or "later",
   with a one-line reason.
7. The open items, listed as open: pricing, commissions, legal obligations, launch jurisdictions.
8. The **three decisions I need to make first**, each with your recommended choice and what would
   change in the design if I chose differently.

Every item that is not from my confirmed requirements is labelled as a suggestion or an assumption.
Selecting a quote never executes a trade, signs anything or moves funds, and the review says where this
is enforced.

## Design
- Visual reference: the proposed visual system in `BLUEPRINT.md`, chapter 8: charcoal #17222A,
  ivory #FAF8F3, brass #AA7834 accents, tabular numerals, visible focus, labelled fields, text beside
  every status colour. It is a proposal, not my decision: say so.
- `Assets/sunset-waterfront.png` on the public site only. On a phone, keep the bars visible and put the
  text below the image. Never imply the image shows inventory, a verified supplier or a real office.
- Working screens: the active organization shown beside every consequential action; units, currency,
  expiry and missing charges always visible in the comparison; on a phone, stacked cards in the same
  field order; the action is labelled "Open discussion"; AI drafts labelled and linked to their evidence.
- Sketch for a desktop width and say how each screen stacks on a phone (390 px wide).

## Light or dark
Not decided by me. Sketch the light version (ivory background), as chapter 8 proposes, and list it as an assumption.

## Not allowed yet
- **Stop after the design review.** Do not write application code, set up a project, install packages,
  connect paid services or deploy anything. Wait for my feedback.
- Off until I authorize them in the chat (CLAUDE.md, "5 Responsibility"): real customer data, outreach
  and live messaging, billing, custody, trade execution, moving funds, real market prices.
  In the design they appear only as labelled simulations or as "later, needs approval".
- Synthetic data only. Never invent missing files, prices, legal conclusions, licences or partner
  relationships.

## Where to work
As CLAUDE.md, "6 Repo", says. If this session starts in the main folder
instead of a worktree, make a worktree for it first; never work on main itself.
This file is the open job; follow it where CLAUDE.md's general notes are older than this job.

## Output
- `milestones/m0-demo-design/DESIGN-REVIEW.md`: the full review, as "A complete design review means" lists.
- `decision-log.md`: this job's rows in its groups (new assumptions, open checks, and the three
  decisions for me as open checks), each with its owner and source.
- Your final message to me is my "first reply": the evidence table, the list of what the first demo needs,
  and the three decisions with your recommendations, in full; then a link to `DESIGN-REVIEW.md` (its local path in your worktree; nothing is pushed yet) for the
  sketches, tables and build plan. End by asking for my feedback.
Claude adds a short README.md in `milestones/m0-demo-design/` that points back to this prompt file
at its final place, `milestones/m0-demo-design/instruction.md` (see "After my yes").

## After my yes
If I give feedback instead of a yes, change the review in this session and show me again; nothing is
committed before my yes.
After my yes, in one commit:
- Fill in "Result" and "What was decided" below (with my answers to the three decisions, if I gave them),
  add a "Finished job" line at the top, and move this file into `milestones/m0-demo-design/`
  (CLAUDE.md, "5 Responsibility", "Living documents").
- `milestones/m0-demo-design/` (README.md, DESIGN-REVIEW.md, this file) and `decision-log.md` go to GitHub.
- Committed and pushed to main as CLAUDE.md, "6 Repo", says. If the push fails
  because main moved, `git fetch origin`, merge `origin/main` into the branch and
  push once more. On a merge conflict or a second failure, stop and tell me.
The next job (building the demo) gets its own prompt file with `/write-prompt-file`.

## Done when
- `DESIGN-REVIEW.md` has all 8 parts of "A complete design review means", and the four named tests.
  Count them in your final message (for example "8 of 8 parts, 4 of 4 named tests, N tests in total").
- Each of the five steps in "Task" appears in the sketches, the states and at least one test.
- No application code exists in the repo (`git status --short -uall` shows only Markdown files), and the
  source folder is unchanged.
- You checked the finished review yourself before showing it to me (the review checker, "Agents"),
  and said what comes from my confirmed requirements and what is suggested, assumed or missing.
- I gave my yes.

## Agents
You (the main session) start two kinds of helper. Each helper does only its own part and stops there.
Only you write `DESIGN-REVIEW.md`, its README and `decision-log.md`.

Order: first the source readers. Then you write the review. Then the review checker. Then you fix what
it found and show me.

If `BLUEPRINT.md` or the source `CLAUDE.md` could not be read, stop and tell me ("Can Claude open them?").

### 1. Source reader (2 helpers, one per PDF)
You read the Markdown and text files yourself (they are short). The readers take
`References/Blueprint.pdf` and `References/Launch-review.pdf`, so you can flag where they differ
from `BLUEPRINT.md`.
Start each one as the `source-reader` subagent (`.claude/agents/source-reader.md`).
Write each reader's prompt from `.claude/skills/write-prompt-file/prompts/source-reader-prompt.md`:
fill in its blanks for that file and this job, and keep its fixed instructions as they are.
If a reader reports a blocker, start it again once, alone. Still blocked: go on without that
file and say so in the review.
- **Responsible for:** reading one PDF and writing down what it says, chapter by chapter, for this job.
- **Stops at:** that one file. It writes nothing and changes no files.
- **Returns:** the three headings of the template: Results, Checks done, Blockers.
  You compare its Results with `BLUEPRINT.md` yourself and list the differences in the review.
- **Must exist before it starts:** the PDF; this file.
- **Can run alongside:** the other reader (each has its own file, and none changes files).

### 2. Review checker (one helper)
Start it as a general-purpose subagent. Write its prompt from
`.claude/skills/write-prompt-file/prompts/review-checker-prompt.md`: fill in its blanks, keep its fixed
instructions. After it returns, `git status --short -uall` must be the same as before.
- **Responsible for:** the check in "Done when" (all of it except my yes). It did not write the review.
  Its check is the check "Done when" asks of you: you read its report and pass its results on to me.
- **Stops at:** its report. It fixes nothing and commits nothing.
- **Returns:** yes or no for each "Done when" check and each of the 8 parts; each gap with where it is;
  every statement it found presented as confirmed that `BLUEPRINT.md`, chapter 1, does not confirm.
  The counts in your final message and under "Result" are the checker's counts.
- **Must exist before it starts:** `DESIGN-REVIEW.md` and `decision-log.md`, finished.
- **Can run alongside:** nothing that changes the review. You fix what it found and run the checker
  once more before showing me. If that second check still finds problems, show me the review anyway and list them.

## Claude decides
- The synthetic names of the people and organizations, the synthetic prices and the quote details.
- The layout of the sketches and of `DESIGN-REVIEW.md` within the order above.
- The proposed tech details in the build plan (libraries, test framework), as proposals, within
  `BLUEPRINT.md`, chapter 5 (TypeScript, PostgreSQL).
Claude lists what it chose in its final message.

## Result
- `milestones/m0-demo-design/DESIGN-REVIEW.md`, version 2: all 8 parts, the 4 named tests (26 tests in total, T1–T26),
  each of the five steps in the sketches, the states and at least one test. Only Markdown changed; the source folder is unchanged.
- Version 1 (4–5 Dec) was replaced at the owner's request ("be more creative ... much better on logic interconnectivity,
  control and workflow", with Diesel Global Trading 2027 as inspiration). Version 1 is kept outside the repo in the project folder.
- Checks: the review checker ran twice on version 1 and once on version 2; its findings were fixed. No third check ran after
  the last fixes. The two PDFs were compared with `BLUEPRINT.md` by text extraction and a word diff instead of the two
  source-reader helpers: identical except page headers.
- Sources read: the source folder (byte-identical to the uploaded copy and to `C:\Users\Mire Link\Precious Metals Global Trading 2027`),
  the course page (5 modules; slides partly), and the Diesel repo (rules, API contract, migrations, authz, decision log).
- Done in a cloud session, not a desktop worktree; committed straight to `main` after the owner's yes.

## What was decided
- D-1 (owner): one discussion room per request; opening it closes the request to new quotes.
- D-2 (owner): the buyer may open a discussion on a quote with gaps; each gap is acknowledged and carried into the room agenda.
- D-3 (owner): reuse only Diesel's stack and patterns, written fresh; no Diesel code or contract, signature, invoice, payment or fee modules.
- The owner approved design review version 2 (5 Dec 2026, 09:10).
- Claude's choices (assumptions A1–A19 in `decision-log.md`): synthetic names (Ardent Vale, Quillstone, Velmora, Tessaro),
  currency SYN and Region North, synthetic prices, persona switcher, demo clock, stack as Diesel with RLS as a second layer.
- Next job (owner's choice): m1 "Spine" from the build plan, prompt file via `/write-prompt-file`.
