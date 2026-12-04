# Instruction: <which job, in a few words: "Job m1, ..." and whether it is a design review or a build>

<!-- Template for a prompt file. Copy it into the project folder as instruction.md
     and fill in every <hint>. Delete a line only if it truly does not apply.
     Made from the course template (likeahumanai-claude-new-ver) by way of the Diesel
     template, changed for the Precious Metals project (December 2026).
     First used for job m0, the demo design review (instruction.md). -->

Read this file first. You are a new Claude session. You have not seen the chat
that wrote this file. Follow CLAUDE.md for who does what, and
`Precious-Metals-Global-Trading-2027/CLAUDE.md` for the project's working instructions.

## Task
<One or two sentences: which job, for whom, and what must exist at the end (the user story, step by step). Say whether it is a design review (no code) or a build, and which step of `BLUEPRINT.md`, chapter 9, it is.>
Work on your own without stopping to ask, until the stop point in "Not allowed yet".
Anything not decided here: you decide, and note it in your final message.

## Sources
<Every file Claude must read, one per line, with a short name and the reading order (`BLUEPRINT.md` chapter 1 first). Say which ones are the source for rules, for design and for synthetic data, which approved design review or earlier job to follow, and which ones to ignore.>

## Can Claude open them?
<Whether the files are in the repo, how to read the PDFs (in parts, by the source readers), which sources are missing and must not be opened (the ChatGPT link), and what is installed on my PC to run the demo (Node.js, PostgreSQL). Say what to do if something is missing.>

## Start from
<What exists now: the approved design review, the app in `app/` after the last job, or nothing.>
<What must be kept working (earlier jobs, the synthetic example: buyer A, sellers B and C, outsider D, the gold bar lot).>
<What stays open and must not be decided (pricing, commissions, legal obligations, launch jurisdictions), and the planning targets to keep visible (eight workspaces, 16 JARVIS specialists).>

## <Word from the task, e.g. "Working" or "A complete design review"> means
<Three to eight short rules that make the word concrete. Each rule should be something Claude can check on the finished work (for example: enforced on the server and in the database, tested with distinct synthetic accounts, every assumption labelled).>

## Design
<What should follow the approved design review and `BLUEPRINT.md`, chapter 8 (palette, image only on the public site, comparison fields, "Open discussion").>
<What should change or be added. Screen sizes to check.>

## Light or dark
<One of: light only / dark only / follow the computer's setting / not decided (then say what to assume).>

## Not allowed yet
<What stays off until I authorize it in the chat (usually: paid services, deployment, real customer data, outreach and live messaging, billing, custody, trade execution, moving funds, real market prices). How it may appear instead (a labelled simulation). Where Claude stops and waits for my feedback.>

## Where to work
<Usually just: "As CLAUDE.md, 6 Repo, says." Name another worktree or branch only if this job must go there. Never straight on main.>

## Output
<For a design review: the review file and the decision-log rows. For a build: where the code goes (usually `app/`) and how I start it on Windows (setup file and commands); migrations, synthetic seed data, `.env.example`, tests, test results file.>
<What the final message to me must contain.>
<Folder for the job record, for example `milestones/m1-identity/`.>
Claude adds a short README.md in that folder that points back to this prompt file.

## After my yes
<What happens if I give feedback instead of a yes.>
<Which files go to GitHub (the job's files, the job folder, this prompt file, `decision-log.md`).>
<How it is committed and reaches main: usually just "As CLAUDE.md, 6 Repo, says." Write more only if this job is different.>

## Done when
- <Something countable that proves nothing is missing (for example: all N parts of the review are there, or every test of this job is written and passes). Say what counts and what does not (later jobs, simulated parts).>
- You checked the finished work yourself before showing it to me, and said what is confirmed, real, simulated, assumed or untested.
- I gave my yes.

## Agents
<The helpers the session starts, or "None: the session does all the work itself." Example: milestones/m0-demo-design/instruction.md, "Agents".>
<For each helper: which prompt template in `.claude/skills/write-prompt-file/prompts/` it uses (source reader, review checker, test writer, checker) and which worker; what it is responsible for; where it stops (which files it may change, and that it does not publish or commit); what it returns; what must exist before it starts; what it can run alongside.>
<The order of the helpers. Which shared parts only the main session edits (for example the review, the database schema, the permission rules, the shared layout). Two helpers never edit the same file; needing another helper's result only sets the order.>
<What happens when a helper fails (for example a file cannot be read, or setup fails), and how many check rounds there are before the work is shown to me.>
<If a helper does the check from "Done when", say that its check counts as yours, which count goes into "Result", and that it cannot judge my yes.>

## Claude decides
<Choices you are happy to leave to Claude (for example: synthetic names and prices, libraries, folder layout inside `app/`, test framework). Never pricing, commissions, legal obligations or jurisdictions. Claude lists what it chose in its final message.>

<!-- Leave the two headings below empty. Claude fills them in after my yes,
     so a fresh session can see from this file alone that the work is done. -->

## Result
<Claude fills this in after my yes: "Done", where the files are (and how to start the demo, for a build), and the countable proof from "Done when".>

## What was decided
<Claude fills this in after my yes: each choice from "Claude decides", my answers to open decisions, and any choice made during the work, one line each, with the answer.>
