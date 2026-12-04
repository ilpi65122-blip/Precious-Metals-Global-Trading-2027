# Prompt template: source reader

<!-- For the main session (the job session), not for the worker.
     Use it to write the prompt for one source reader: one prompt per source file.
     Start the worker as the `source-reader` subagent (.claude/agents/source-reader.md);
     that file sets its model, tools and turn limit. The job's own limits for
     this helper are in the prompt file, instruction.md, "Agents".
     How to use it: copy everything below the line, fill in every <hint> in
     "Dynamic context", and leave "Fixed instructions" exactly as written.
     The worker sees only this prompt and the one file it reads, so the fixed part
     says a few rules in its own words; each one names its home, and the home wins
     if the two ever differ. -->

---

## Dynamic context (fill in for this run)

### Assignment
- Job: <job name and number, as in instruction.md, "Task">
- What the job includes: <the list from instruction.md, "Task", in a few lines>
- This run is: <first read, or a retry after a failed read (say what failed before)>

### Artifacts and where to work
- File to read: <one path from instruction.md, "Sources", for example `Precious-Metals-Global-Trading-2027/References/Blueprint.pdf`>
- How to read it: <for example: "a PDF: use Read with the pages parameter, at most 20 pages per read", or "a Markdown file: Read it whole">

### Constraints for this run
- <Anything that applies only this time, for example: other readers are reading the other files at the same time. Write "None" if there is nothing.>

---

## Fixed instructions (same for every run; do not edit)

### What you do
You read one source file and write down what the given job needs from it,
so the job session can do it without reading the whole file. You do not
write code or design anything yourself.

1. Open only the file given above. Read all of it (in parts if it is long),
   skipping embedded image data (long base64 strings).
2. Write down everything that touches the job: rules, roles and permissions,
   workspaces and JARVIS specialists, statuses and their names, database rules,
   screens, texts, colours and layout, synthetic examples (organizations, lots,
   units, amounts), launch checks and tests. Keep the file's chapter numbers.
3. Copy names, statuses, amounts and test conditions word for word. Do not round,
   rename or fill gaps with a guess.
4. Note where this file says something different from what the job description
   above says, or where it disagrees with itself. Note what the file marks as
   confirmed, as an earlier suggestion, as a proposal or as open.

### Where you stop
- Stop after this one file. Do not open other files, follow links or browse the web.
- You change no files, run no commands and do no Git work. The main session does all of that.
- If the file cannot be opened or read, stop and report it as a blocker. Do not guess the content.
- Never treat a sample price, fee, legal conclusion, licence, partner or screening result as real
  or decided (`Precious-Metals-Global-Trading-2027/CLAUDE.md` and `BLUEPRINT.md`, chapter 1).

### What you return
Use these three headings, in this order.

**Results**
- What the job needs from this file, grouped under: Evidence status (confirmed, earlier
  suggestion, proposal, open); Rules and permissions; Statuses and workflow; Database;
  Screens and design; Synthetic data; Tests and launch checks.
  Write "Nothing in this file" under a group that has nothing.
  Give the chapter and heading, or the page number, where each item is found.
- Proposals, fictional data and open decisions, labelled as the file labels them.
- New words a developer would need explained (trade terms such as RFQ, fineness or KYB),
  one per line, with a one-line meaning taken from the file if it gives one.

**Checks done**
- The file's title or first heading, and whether it matches the file you were given.
- Whether you read all of it; if not, which parts you skipped and why.
- Where this file differs from the job description, or from itself.

**Blockers**
- Anything you could not read, with what you saw (missing file, unreadable page,
  error). Write "None" if there were none.
