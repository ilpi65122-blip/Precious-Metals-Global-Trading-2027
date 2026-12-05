# Decision log

The decision log the project's working instructions ask for
(`Precious-Metals-Global-Trading-2027/CLAUDE.md`). Kept by Claude at the end of each job
(CLAUDE.md, "5 Responsibility", "Living documents"). I make the decisions; Claude writes them down.
Every row cites its source. Details of each job are in its prompt file,
`milestones/<job>/instruction.md`, "What was decided".

New decisions use the fields `BLUEPRINT.md`, chapter 1, asks for: ID, owner, date, source, scope
and the choice it supersedes.

## 1 My decisions

| ID | Owner | Date | Decision | Scope | Source | Supersedes |
|---|---|---|---|---|---|---|
| H-1 | Me | 2026-12-04 | The course harness is used for this project, as in the Diesel repo. | Process | This chat (harness setup) | — |
| H-2 | Me | 2026-12-04 | The source folder lives unchanged in `Precious-Metals-Global-Trading-2027/`; the demo will go in `app/`. | Process | This chat (harness setup) | — |
| H-3 | Me | 2026-12-04 | The first job is a design review with no code; I give feedback before any code is written. | Job m0 | My first prompt (`instruction.md`) | — |
| H-4 | Me | 2026-12-04 | Pricing, commissions, legal obligations and launch jurisdictions stay open. | All | My first prompt (`instruction.md`) | — |
| D-1 | Me | 2026-12-05 | One discussion room per request; opening it closes the request to new quotes. | Demo design | My answer in the project chat, 5 Dec 08:58 | A6 (assumption) |
| D-2 | Me | 2026-12-05 | The buyer may open a discussion on a quote with gaps: each gap is acknowledged and carried into the room agenda. | Demo design | My answer in the project chat, 5 Dec 08:58 | A19 (assumption) |
| D-3 | Me | 2026-12-05 | Reuse only Diesel's stack and patterns, written fresh; no Diesel code, contract, signature, invoice, payment or fee modules. | Build jobs | My answer in the project chat, 5 Dec 08:58 | — |

Business decisions confirmed earlier: see `BLUEPRINT.md`, chapter 1, "Confirmed by the user".

## 2 Earlier assistant suggestions (not confirmed)

| Item | Source |
|---|---|
| Eight workspaces, an orchestrator with 16 specialist agents, memberships, commissions, VPS hosting, KYB, KYC, AML and custody controls. Planning targets only. | `BLUEPRINT.md`, chapter 1, "Earlier assistant outline" |

## 3 Proposals (not confirmed)

| Item | Source |
|---|---|
| Chapters 2–10 of `BLUEPRINT.md` are proposed defaults until I record approval. | `BLUEPRINT.md`, chapter 1, "How to read this blueprint" |
| Patterns from the Diesel project (case spine, correction loop, gates, scoped JARVIS, one-transaction engine). Proposed here; Diesel data and decisions do not carry over. | Diesel repo; DESIGN-REVIEW part 2 [D] |

## 4 New assumptions

| ID | Owner | Date | Assumption | Scope | Source |
|---|---|---|---|---|---|
| A1 | Claude | 2026-12-05 | JARVIS in the demo is simulated (rule-based text, no AI model call) | m0 demo | `instruction.md`; DESIGN-REVIEW part 2 |
| A2 | Claude | 2026-12-05 | Demo sign-in is a local persona switcher, no passwords | m0 demo | DESIGN-REVIEW part 2 |
| A3 | Claude | 2026-12-05 | Synthetic currency "SYN" and region "Region North" | m0 demo | DESIGN-REVIEW part 2 |
| A4 | Claude | 2026-12-05 | Fineness stored with one decimal (allows 999.9) | m0 demo | DESIGN-REVIEW part 2 |
| A5 | Claude | 2026-12-05 | Buyer sees quotes as they arrive (sealed bids is a further decision) | m0 demo | DESIGN-REVIEW part 8 |
| A6 | Claude | 2026-12-05 | One room per RFQ, closing the RFQ (decided: D-1) | m0 demo | `BLUEPRINT.md` ch. 4; DESIGN-REVIEW part 8 |
| A7 | Claude | 2026-12-05 | Demo clock the presenter can move, to show deadlines and expiry | m0 demo | DESIGN-REVIEW part 2 |
| A8 | Claude | 2026-12-05 | Notifications are local previews, never with confidential terms | m0 demo | DESIGN-REVIEW part 4.4 |
| A9 | Claude | 2026-12-05 | Light theme (ivory background) | m0 demo | `instruction.md` "Light or dark" |
| A10 | Claude | 2026-12-05 | Stack as in Diesel (Node + TypeScript, Fastify, server-rendered pages, SQL migrations, Vitest, PGlite default, PostgreSQL via DATABASE_URL); RLS as a second layer | Build jobs | DESIGN-REVIEW part 2; Diesel decision-log M1 |
| A11 | Claude | 2026-12-05 | Quote deadline ends free revisions; after it only answers to a correction request, until decide-by | m0 demo | DESIGN-REVIEW 3.3 |
| A12 | Claude | 2026-12-05 | Suppliers may submit with blanks; each blank becomes a gap, never a zero | m0 demo | DESIGN-REVIEW 3.3 |
| A13 | Claude | 2026-12-05 | A supplier not selected learns only "not selected" | m0 demo | DESIGN-REVIEW 3.4; Diesel M2 |
| A14 | Claude | 2026-12-05 | Revisions made before a revocation stay in history but cannot be selected | m0 demo | DESIGN-REVIEW T3 |
| A15 | Claude | 2026-12-05 | An expired quote is final: it cannot be revised, extended or selected | m0 demo | DESIGN-REVIEW 4.2 |
| A16 | Claude | 2026-12-05 | "Request access" on the public page sends nothing in the demo | m0 demo | DESIGN-REVIEW 3.4 |
| A17 | Claude | 2026-12-05 | Case spine, workflow engine, transition table, gates, database details and build plan are this review's proposals | m0 demo, build jobs | DESIGN-REVIEW parts 3–5 |
| A18 | Claude | 2026-12-05 | Operator control tower sees metadata only (no prices, terms, notes, messages) | m0 demo | DESIGN-REVIEW 3.4; `BLUEPRINT.md` ch. 3 |
| A19 | Claude | 2026-12-05 | Gaps may be carried into the room with explicit buyer acknowledgement (decided: D-2) | m0 demo | DESIGN-REVIEW 3.3, part 8 |

## 5 Open checks

| Item | Owner | Blocks | Source |
|---|---|---|---|
| Original ChatGPT conversation, earlier business decisions, original metals images and PDFs are missing. | Me | Reconciling chapter 1 | Source `README.md`, "Missing sources" |
| Every launch review item is open. | Me | Real participant data, commercial use, release | `BLUEPRINT.md`, chapter 10 |
| Further: sealed bids vs as received; operator visibility beyond metadata | Me | Buyer screens; control tower | DESIGN-REVIEW part 8 |
| Product spec gaps: bar sizes, accepted refiners, serials, currency, region, delivery terms, tax, insurance, quote firmness | Me | Real lots beyond the synthetic example | DESIGN-REVIEW part 1, G2–G5 |
| Legal effect (if any) of "Open discussion" | Me + counsel | Wording beyond the demo | `BLUEPRINT.md` ch. 4; DESIGN-REVIEW part 7 |
