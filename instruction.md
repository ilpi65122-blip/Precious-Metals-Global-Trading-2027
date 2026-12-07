# Instruction: Job m6, "Release check" (the last job of the local demo: a check, not a build)

> **Draft job file, on the review branch only.** Geo said "continue" on 7 Dec 2026 (21:56 Amsterdam), in answer to
> "the release check is the only step left and starts when you say so". This file was written directly by Claude from
> the approved design review, not through the `/write-prompt-file` questions; the choices are under "Claude decides"
> for Geo to confirm or change. It is not on `main`: it goes there with the job, after Geo's yes.

Read this file first. Follow CLAUDE.md for who does what, and `Precious-Metals-Global-Trading-2027/CLAUDE.md` for the
project's working instructions. Everything in `milestones/m2-rfq-quotes/instruction.md` still applies unless this file
says otherwise ("Not allowed yet", "Design", "Where to work", "Agents", "After my yes", "Working means").

## Task
Do build plan row "m6 Release check" of the approved design review (`milestones/m0-demo-design/DESIGN-REVIEW.md`,
part 5): **the full walkthrough, on both databases, with a report of what ran and what is simulated.** No new screen,
no new table, no new step of the story. "Release" here means: the local synthetic demo is complete as designed. It
does not mean deployment, real participants or commercial use; those need `BLUEPRINT.md` chapter 10, which stays open.

At the end:
1. On my Windows PC, one command, `npm run release-check` in `app`, runs everything that can run there and writes
   `app\release-check-result.md`: repo hygiene, type check, all tests on PGlite, all tests on PostgreSQL (if I give it
   a test database), migrations down and up again, a live walk of the real demo program with the JARVIS worker as its
   own process, and the browser tests. It never touches my demo database and sends nothing.
2. `milestones/m6-release-check/RELEASE-CHECK.md` says, for the whole demo (m1 to m5): what ran where, every test
   T1 to T26 with its files, the `BLUEPRINT.md` chapter 9 release tests with what the demo covers and what it does
   not, what is real and what is simulated, what was never built, and every open decision.
3. The guide (`app/SETUP-WINDOWS.md`) has one section for the release check.

## Sources
The design review part 5 (row m6, 5.1 tests), parts 6 to 8; `BLUEPRINT.md` chapters 9 and 10; the five job records in
`milestones/`; `decision-log.md`; `app/tests/RESULTS.md`.

## Start from
`main` (m1 to m5; 1736 + 11 tests green). Nothing of m1 to m5 changes its behaviour.

## Output
- `app/src/cli/release-check.ts` and the script `release-check` in `app/package.json`.
- `milestones/m6-release-check/RELEASE-CHECK.md` and `README.md`; `app/tests/RESULTS.md`; `decision-log.md`.
- Small fixes found by the check, each listed in the README.

## Agents
The checker helper (`.claude/skills/write-prompt-file/prompts/checker-prompt.md`), from a fresh copy: the command of
step 1, and the whole five-step story in a browser at 1440 × 900 and 390 × 844, with the demo on PGlite and once on
PostgreSQL. No test writer: m6 adds no behaviour to test.

## Done when
`npm run release-check` passes in the cloud session with every step run (both databases, browser); the checker's
round has no open finding; the report names everything that is simulated, not built or untested. Any failure blocks
my yes. I ran `npm run release-check` once on my PC and gave my yes.

## Claude decides (listed for Geo)
- The check is one program that runs on Windows, macOS and Linux and skips, by name, what a computer cannot run.
- The live walk uses a throw-away database folder (`PMGT_DATA_DIR`, set only by the check).
- The worker stops by itself when the demo that started it is gone (found by the m5 checker: a hard stop of the demo
  left the worker running).
- Never: pricing, commissions, legal obligations, jurisdictions, sealed bids versus as received, the final roles of the
  eight workspaces and 16 JARVIS specialists; any item of `BLUEPRINT.md` chapter 10. The report lists them as open.

## Result

## What was decided
