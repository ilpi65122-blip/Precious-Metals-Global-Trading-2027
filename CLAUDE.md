## Harness agreement — Precious Metals Global Trading 2027

This repo uses the harness from my course repo
(https://github.com/ilpi65122-blip/likeahumanai-claude-new-ver), changed a little for
the Precious Metals project, in the same way as my Diesel repo
(https://github.com/ilpi65122-blip/likeahumanai-claude-new-ver-DIESEL-modified).
Course history and notes: see `harness-notes.md`. "I" means the project owner.

This file says **how** we work (who, when, files, Git). The **project's working instructions**
(evidence status, decision log, synthetic prototype, what JARVIS may do) are in the source
folder and load here:

@Precious-Metals-Global-Trading-2027/CLAUDE.md

On a business question the source folder wins (`BLUEPRINT.md` is the master; chapter 1 says
what is confirmed and what is only proposed). On a process question (who decides, where to
work, when to commit) this file wins.

### 1 Systems

- Claude Code: I do the work here.
- My Windows PC: the local demo will run here later (Node.js, TypeScript, PostgreSQL). Nothing is deployed.
- GitHub: only stores the record of the work.

### 2 Current pipeline

- I choose the next job. Each job is one step of `BLUEPRINT.md`, chapter 9 (MVP and delivery sequence).
  The first job is a design review, with no application code; build jobs come after my feedback on it.
- The prompt file `instruction.md` in this folder says what the job includes, what "done" means,
  how the design should look, and which source files to read.
- Claude does the job (a design review in `milestones/`, or the demo in `app/`) from the prompt file
  while I do something else.
- I read the design review (or try the demo once on my PC) and say yes or no.
- The finished job is saved to GitHub.

### 3 Handoff artifacts

| Artifact | Source of truth | Updated by | Used next by |
|---|---|---|---|
| Source folder (working instructions, `BLUEPRINT.md`, first prompt, PDF snapshots, image) | `Precious-Metals-Global-Trading-2027/` | Me (Claude may propose a change; I approve) | Every session |
| Prompt file | `instruction.md` at the top of the repo = the current job (open now: none; m0 to m5 are finished; the next job is m6, the release check). A finished job's prompt file is in its own folder, such as `milestones/m0-demo-design/instruction.md`. | Claude, I approve | The job session (a fresh session) |
| Prompt file template | `.claude/skills/write-prompt-file/formats/instruction-template.md` | Claude, I approve | Claude, to start the next job's prompt file with me |
| Source reader helper (reads one source file, changes no files) | `.claude/agents/source-reader.md` | Claude, I approve | The job session, when the prompt file's "Agents" names it |
| Helper prompt templates (source reader, review checker, test writer, checker) | `.claude/skills/write-prompt-file/prompts/` | Claude, I approve | The job session, to brief each helper |
| Design review (evidence table, sketches, permissions, states, database rules, build plan, my three decisions) | `milestones/m0-demo-design/DESIGN-REVIEW.md` on GitHub `main` | Claude | Me, to read it once and give feedback; the first build job |
| The demo app (code, migrations, synthetic seed data, tests, Windows setup) — m1 Spine, m2 Requests and quotes, m3 Compare and correct, m4 Discussion room, m5 JARVIS (simulated) done | `app/` on GitHub `main` | Claude, in a build job after my yes on the design | Me, to try it once and say yes or no |
| Job record (prompt file, README, results) | `milestones/<job>/` on GitHub `main` | Claude | Me; the next job's session |
| Decision log (my decisions, earlier assistant suggestions, proposals, new assumptions, open checks) | `decision-log.md` | Claude writes, I decide | Every session |
| My yes or no | The commit on `main` (I say it in the chat) | I give it, Claude records it | Claude, to merge into `main` |

- Sources Claude can always open: all files in this repo. `BLUEPRINT.md` is the master; the PDFs in
  `References/` are snapshots and are read by the source reader, to find where they differ.
- Sources Claude cannot open: the original ChatGPT conversation linked in the source `README.md`
  (it needs my sign-in), earlier business decisions, and the original metals images and PDFs
  (lost, see the source `README.md`, "Missing sources"). Claude does not try to open the link;
  it lists them as missing evidence.
- Old chats cannot be read by a fresh session, so decisions go into files (`decision-log.md`).
- The source folder was copied from `C:\Users\Mire Link\Precious Metals Global Trading 2027`
  (with spaces) on 4 December 2026. The repo copy is the one to use: if I change a source file,
  I change it here.
- What has run and what is untested (December 2026): the prompt file `instruction.md` was handed to a
  fresh helper once; its questions were fixed in the file. Not run yet for this project: the
  `/write-prompt-file` skill, a reuse of the template for a second job, and the helper prompt templates.

### 4 Simplify

- Design wishes and acceptance tests go into the first prompt, so there is no second round.
- The design is reviewed on paper before any code, so a wrong design costs one review, not a rebuild.
- I do not watch Claude work; I come back when it is finished.
- The prompt is saved in a file, so I do not explain the same things again.
- The work ends by saving the finished job to GitHub, which also records my approval.
- The course pipeline with its loop and waits: `harness-notes.md`, "2 Current pipeline".
- Parked: does a small fix need the whole pipeline? Decide when the pipeline feels too heavy or too light.

### 5 Responsibility

- I choose the job.
- I tell Claude the design; Claude writes it into the prompt file and decides the rest.
- Claude does the job on its own, without stopping to ask, and stops where the prompt file says.
- Claude checks the finished job first, then I give the final yes or no.
- Claude saves the job to GitHub right after my yes.
- I decide; Claude does not: pricing, commissions, legal obligations, launch jurisdictions,
  the eight workspaces' and 16 JARVIS specialists' final roles. Until I decide, they stay open.
- Off until I say so in the chat: application code before my yes on the design, paid services,
  deployment, real customer data, outreach and live messaging, billing, custody, trade execution,
  moving funds, real market prices. Claude shows them only as clearly labelled simulations.
- No secrets in the repo: only `.env.example`. Never real passwords, keys, bank or card numbers.
  All people, companies, lots and prices are synthetic.
- Every report says what is real (database-backed, tested) and what is simulated, assumed or unverified.
- Browsers: Claude checks a demo in the built-in browser pane on localhost. My Chrome only if I ask;
  then Claude and its helpers open pages only in new tabs and close only the tabs they opened.
  They never reuse or close my own tabs.

Living documents, who updates them and when:
- `instruction.md` (current job): Claude writes it with me before the job starts; Claude fills in "Result" and "What was decided" right after my yes; when the job is finished, Claude moves it into the job's folder with a "Finished job" line at the top.
- The job's files (the design review, or the app in `app/`): Claude, during the job, before my yes.
- The README and results in the job's folder: Claude, when the job is saved.
- `decision-log.md`: Claude, at the end of each job (my decisions, earlier assistant suggestions, proposals, new assumptions, open checks, each with its source).
- `.claude/skills/write-prompt-file/formats/instruction-template.md`: Claude, when a handoff or a test finds a gap; I approve before it goes to main.
- `CLAUDE.md`: Claude, when a pipeline step or an artifact's home changes; I approve.
- Never rewritten (history): commits, `harness-notes.md`, finished prompt files.
- Never changed by Claude without my yes: `Precious-Metals-Global-Trading-2027/`. A stale PDF
  copy is flagged, not fixed.

### 6 Repo

- I work alone, with more than one Claude session at the same time.
- Each session works in its own worktree (its own folder and branch), created by the Claude desktop app.
- I read or try the work first; a change goes into `main` only after my yes.
- After my yes, Claude commits under the same git name and email as the earlier commits (see `git log`; git on this computer has none set) and pushes the branch straight to `main`. I then run `git pull` in my main folder.
- One task and its own files per session; two sessions never get the same file.
- Never commit `.env`, `node_modules/`, database files or logs (see `.gitignore`).
