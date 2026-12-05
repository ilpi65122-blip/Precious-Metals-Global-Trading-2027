# Precious Metals Global Trading 2027 — with the course harness

A proposed wholesale precious metals quotation marketplace with a JARVIS AI assistant,
designed and built by Claude Code in jobs, using the harness from
[likeahumanai-claude-new-ver](https://github.com/ilpi65122-blip/likeahumanai-claude-new-ver)
(adapted the same way as the Diesel repo). All data is synthetic.

| Where | What |
|---|---|
| `CLAUDE.md` | The harness agreement: who does what, pipeline, files, Git |
| `Precious-Metals-Global-Trading-2027/` | The source folder, unchanged: working instructions (`CLAUDE.md`), `BLUEPRINT.md` (the master), first prompt, PDF snapshots, image |
| `instruction.md` | The open job, when there is one (none now; m0 is finished in `milestones/m0-demo-design/`) |
| `milestones/` | One record folder per finished job |
| `app/` | The demo app (from a later build job; not started) |
| `decision-log.md` | My decisions, earlier assistant suggestions, proposals, new assumptions, open checks |
| `.claude/` | The write-prompt-file skill, its template, the source-reader helper and the helper prompt templates (source reader, review checker, test writer, checker) |
| `harness-notes.md` | History: how the harness was made in the course |

## Start the open job

Open a fresh Claude Code session in this folder (the desktop app gives it its own worktree) and send:

> Do the job in `@instruction.md`. Follow it and CLAUDE.md throughout.

## Start the next job

When the open job is finished, run `/write-prompt-file` and name the next job.
