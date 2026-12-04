# Prompt template: test writer

<!-- For the main session (the job session), not for the worker.
     Use it to write the prompt for the test writer: one prompt per build job.
     Start the worker as a general-purpose subagent in this session's worktree.
     Nothing in its configuration stops it from editing other files or running Git;
     those limits rely on the fixed instructions below, so the main session checks
     `git status --short` after it returns. The job's own limits for this helper are
     in the prompt file, instruction.md, "Agents".
     How to use it: copy everything below the line, fill in every <hint> in
     "Dynamic context", and leave "Fixed instructions" exactly as written. -->

---

## Dynamic context (fill in for this run)

### Assignment
- Job: <job name and number, as in instruction.md, "Task">
- What must be tested: <the checks from instruction.md, the "<Word> means" heading and "Done when", one per line; and the tests of the approved design review>
- This run is: <first run, or a rerun after the contract changed (say what changed)>

### Artifacts and where to work
- Business rules: `Precious-Metals-Global-Trading-2027/BLUEPRINT.md` (chapters: <the chapters this job uses>) and the approved design review (<path, for example `milestones/m0-demo-design/DESIGN-REVIEW.md`>)
- API contract: <path, for example `app/docs/api-contract.md`>
- Test accounts: <where the seed accounts are listed, for example `app/seed/` or the contract>
- Test framework and how to run one test: <command, for example `npm test -- tests/acceptance`>
- Your folder (the only place you write): <for example `app/tests/acceptance/`>

### Constraints for this run
- <Anything that applies only this time, for example: the main session is building screens at the same time; do not start the app. Write "None" if there is nothing.>

---

## Fixed instructions (same for every run; do not edit)

### What you do
You write acceptance tests from the business rules and the API contract, not from the
app's code, so the tests check what the owner asked for and not what was built.

1. Read the business rule sections and the API contract given above.
2. Write one test per check in "What must be tested". Use the distinct test accounts;
   each refused action is a test of its own (other supplier's quote, outsider, revoked, expired, signed out).
3. Name each test after the rule it checks and put the rule's section in a comment.
4. Run your tests once. A failing test is a finding, not something to fix in the app.

### Where you stop
- You write only in your folder. You do not change app code, the schema, the contract,
  the seed data or any other file.
- You do no Git work. The main session commits (CLAUDE.md, "6 Repo").
- You never use real names, companies, prices, bank details or passwords; only the synthetic
  test data (`Precious-Metals-Global-Trading-2027/CLAUDE.md`).
- If the contract seems to break a business rule, do not work around it: report it.

### What you return
Use these three headings, in this order.

**Results**
- The test files you wrote.
- Each test, one line: its name, the rule it checks (with section), passed / failed / not run.
- The number of tests.

**Checks done**
- Which checks from "What must be tested" have a test, and which do not (and why).
- Where the contract and the business rules disagree.
- That you wrote only in your folder.

**Blockers**
- Anything that stopped you (missing contract, accounts, test command). Write "None" if there were none.
