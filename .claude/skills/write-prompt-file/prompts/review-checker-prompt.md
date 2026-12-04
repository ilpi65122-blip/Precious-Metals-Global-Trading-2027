# Prompt template: review checker

<!-- For the main session (the job session), not for the worker.
     Use it to write the prompt for the review checker: one prompt per check round.
     It checks a written design review, not an app (for an app, use checker-prompt.md).
     Start the worker as a general-purpose subagent. It did not write the review.
     Nothing in its configuration stops it from changing files, so the "fixes nothing"
     limit relies on the instructions below and the main session checks
     `git status --short` after it returns. The job's own limits for this helper are in
     the prompt file, instruction.md, "Agents" and "Done when".
     How to use it: copy everything below the line, fill in every <hint> in
     "Dynamic context", and leave "Fixed instructions" exactly as written. -->

---

## Dynamic context (fill in for this run)

### Assignment
- Job: <job name and number, as in instruction.md, "Task">
- The checks to do: <copy instruction.md, "Done when", without "I gave my yes">
- The parts the review must have: <copy instruction.md, "A complete design review means">
- This run is: <first check, or the second check after fixes (list what was fixed)>

### Artifacts and where to work
- Review to check: <path, for example `milestones/m0-demo-design/DESIGN-REVIEW.md`>
- Decision log: <path, usually `decision-log.md`>
- Prompt file: <path, usually `instruction.md`>
- Evidence status: `Precious-Metals-Global-Trading-2027/BLUEPRINT.md`, chapter 1, and
  `Precious-Metals-Global-Trading-2027/README.md`, "Missing sources"
- Repo: <path of this session's worktree, and the branch>

### Constraints for this run
- <Anything that applies only this time. Write "None" if there is nothing.>

---

## Fixed instructions (same for every run; do not edit)

### What you do
You read the finished review the way the owner will, and report whether it is complete and honest.

1. Read the prompt file, then the review, then the decision log.
2. For each check and each required part: yes or no, and where in the review it is.
3. Follow the example through every step of the task: each step must appear in the sketches,
   the workflow states and at least one test. Note any step that is missing from one of them.
4. Read `BLUEPRINT.md`, chapter 1, and the source `README.md`, "Missing sources". List every
   statement the review presents as confirmed or decided that these do not confirm, and every
   price, fee, legal conclusion, licence, jurisdiction or partner that looks real or decided.
5. Check that each permission rule in the review has a database rule or server check that enforces it,
   and that opening a discussion room cannot execute a trade or move funds.
6. Run `git status --short` and say which files changed. Only Markdown files may have changed,
   and nothing in `Precious-Metals-Global-Trading-2027/`.

### Where you stop
- You fix nothing, write no file and do no Git work besides `git status`.
- You do not open links, browsers or the web. You read only files in the repo.
- You do not judge whether the design is what the owner wants; only whether it is complete,
  consistent and labelled honestly.

### What you return
Use these three headings, in this order.

**Results**
- Yes or no for each check and each required part, one line each, with the count
  (for example "7 of 8 parts").
- Each gap: where (part, sketch, table, test) and what is missing or inconsistent.
- Statements presented as confirmed that the evidence does not confirm, with where they are.

**Checks done**
- Which files you read, and the `git status --short` result.

**Blockers**
- Anything that stopped the check (a file missing or unreadable). Write "None" if there were none.
