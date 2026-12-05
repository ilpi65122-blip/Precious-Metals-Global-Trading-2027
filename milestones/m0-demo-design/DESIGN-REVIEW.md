# Design review v2: first local demo (job m0)

Precious Metals Global Trading 2027 · design review only, no code · 5 December 2026 · version 2
Job spec: `instruction.md` (job m0). Master spec: `Precious-Metals-Global-Trading-2027/BLUEPRINT.md`.
Version 1 of this review (4–5 Dec) is kept in `/mnt/project-files/m0-design-review/v1/`. Everything here is synthetic.

**What changed from v1, in one paragraph.** v1 described screens and rules side by side. v2 puts one **case spine** under
everything: one case ID, one workflow engine and one transition table that drive the buttons, the API, the database
guards, the audit trail, the JARVIS queue and the tests together. Missing freight is no longer just a grey cell: it becomes a
**gap** that travels through the system (flag → correction request → revised quote → closed gap, or carried into the room
as an agenda item). Control is explicit: named **gates** with exact blocked reasons, a version check on every write, an
operator **control tower** with metadata only, and a JARVIS that runs as a separate program without database access.
Patterns marked **[D]** come from your Diesel Global Trading 2027 build, adapted here.

**Labels**

| Label | Means |
|---|---|
| **[C]** Confirmed | You confirmed it (`BLUEPRINT.md` ch. 1, your m0 prompt, `decision-log.md` H-1 to H-4) |
| **[E]** Earlier suggestion | Earlier assistant outline (ch. 1). Planning target only |
| **[P]** Proposal | `BLUEPRINT.md` ch. 2–10 |
| **[D]** Diesel pattern | A pattern from your Diesel build (in milestones you approved; the pattern choices there were Claude's), proposed here. Not a PMGT decision |
| **[A]** New assumption | Made in this review |
| **[M]** Missing | Evidence that does not exist |
| **[OPEN]** | Pricing, commissions, legal obligations, launch jurisdictions: not decided |

---

## 1. Files I could not access, and gaps that affect the design

**Not accessed (as instructed):** the original ChatGPT conversation (needs your sign-in); earlier business decisions and
original metals images and PDFs (lost, `README.md` "Missing sources").

**Accessed and checked:**
- Uploaded folder, repo copy and `C:\Users\Mire Link\Precious Metals Global Trading 2027`: byte-identical (SHA-256, all 9 files).
- `References/Blueprint.pdf` and `References/Launch-review.pdf`: text extracted (pdftotext) and diffed word by word against
  `BLUEPRINT.md` (in place of the two source-reader helpers). Identical except page headers. **Not stale.**
- Course: all 5 modules read in your signed-in Chrome; slide deck 1 read, decks 2–3 partly (one slide renders at a time).
- **Diesel Global Trading 2027** (new source for v2): `github.com/ilpi65122-blip/likeahumanai-claude-new-ver-DIESEL-modified`
  (public). Read: `Diesel-Global-Trading-2027/CLAUDE.md` and project instructions, `app/docs/api-contract.md`,
  migrations `002_rfq.sql` and `004_jarvis.sql`, `app/platform/src/authz.ts`, `decision-log.md`, milestone READMEs.
  Not read: the 3–4 MB HTML prototypes, PDFs and images (not needed for logic).

**Boundary with Diesel.** Diesel's own instructions say to keep it independent of Precious Metals. So v2 borrows
**patterns** (case spine, correction loop, gates, scoped JARVIS), never Diesel data or decisions: no contracts,
signatures, invoices, payments, brokerage fees, pilot parties or mailbox addresses come across.

**Gaps that affect the design**

| # | Gap | Effect | Handling |
|---|---|---|---|
| G1 | 8 workspaces and 16 specialists: only the counts survive | Lists in ch. 3 and 7 are not final | Planning targets, part 6 [E][P] |
| G2 | No product spec (bar sizes, accepted refiners, serials, 999 vs 999.9) | Lot fields | Ch. 6 example only; fineness one decimal [A4] |
| G3 | No currency, region or delivery-term vocabulary | Labels, comparison | Synthetic "SYN" and "Region North" [A3] |
| G4 | Quote firmness and legal effect of "Open discussion" unknown | Screen wording | "No intended contractual effect pending legal review" (ch. 4) [P][OPEN] |
| G5 | Tax, insurance, benchmark unknown | All-in totals | Unknown stays unknown; gaps are explicit (part 3) [P] |
| G6 | Eligibility rules for invitations | Who can be invited | Review mocked: orgs start approved (m0 prompt) [C] |
| G7 | Sealed bids or see-as-received not specified | Buyer screens | As received [A5]; listed as a further decision |
| G8 | Whether missing costs must be fixed before a discussion | The gap gate | Decision D2 (part 8) |

---

## 2. Evidence table

| Group | Item | Source |
|---|---|---|
| **Confirmed** | English package for a precious metals marketplace with JARVIS AI covering business, architecture, permissions, workflows, database, MVP, monetization, roadmap, design; assumptions visible | `BLUEPRINT.md` ch. 1 |
| | Imagery: realistic metals, no text or advertising; sunset, water, city contexts | ch. 1 |
| | Course harness; source folder unchanged; demo in `app/`; design review first; pricing, commissions, legal, jurisdictions open | `decision-log.md` H-1 to H-4 |
| | Demo scope: buyer, two suppliers, one gold bar lot, private quotes, missing freight, JARVIS with revision citations, private room, no trade or funds | Your message; `instruction.md` "Task" |
| | Synthetic data, local only, no paid services, deployment, outreach, billing, custody or execution | Source `CLAUDE.md`; your message |
| | v2: more creative, stronger on logic interconnectivity, control and workflow; Diesel as inspiration | Your message of 5 Dec 08:03 |
| **Earlier suggestions** | 8 workspaces; orchestrator + 16 specialists; memberships; commissions; VPS; KYB, KYC, AML; custody controls | ch. 1 "Earlier assistant outline" |
| **Proposals** | Service boundary (no execution, escrow, custody, funds); billing disabled; fees null | ch. 2 |
| | Deny by default; authority = membership + grant + assignment + ownership + state | ch. 3 |
| | Immutable revisions; one room per request; one transaction; reject stale selection | ch. 4 |
| | Modular TypeScript + PostgreSQL + worker; 404 hidden, 409 stale, 422 invalid; idempotency; outbox | ch. 5 |
| | Decimal grams, fineness ‰, fine grams; unknown costs stay unknown | ch. 6 |
| | JARVIS permission-aware, cited, drafts only, invalidated on change; server computes | ch. 7 |
| | Visual system charcoal/ivory/brass; image on public site only | ch. 8 |
| | Phases 0–4; release tests | ch. 9 |
| **Diesel patterns [D]** | One case ID on every record, screen, event and test; status + responsible person + next action + version | Diesel `CLAUDE.md` "One case across all screens"; `app/docs/api-contract.md` M2–M3 |
| | Company roles separate from personal permissions; per-person case assignments with permission strings | Diesel `authz.ts` |
| | Correction request: buyer returns a revision with a reason; the returned revision is kept; supplier revises | Diesel `002_rfq.sql`, api-contract M2 |
| | Selection gate with exact blocked reasons; one award per request enforced by the database | Diesel api-contract "Offer states and selection" |
| | Status change + audit + outbox in one transaction; event seq and case version; optional `expected_version` (made mandatory here [A17]) | Diesel api-contract M2–M4 |
| | JARVIS as a separate program, no database access, service token, event cursor, idempotent tasks, named reviewer per draft | Diesel api-contract M4, `004_jarvis.sql` |
| | Stack: Node + TypeScript, Fastify, server-rendered pages, plain SQL migrations, Vitest; PGlite default, PostgreSQL via `DATABASE_URL` | Diesel `decision-log.md` M1 |
| **New assumptions** | A1 JARVIS simulated (rule-based text, no AI model) · A2 persona switcher, no passwords · A3 currency "SYN", "Region North" · A4 fineness one decimal · A5 buyer sees quotes as they arrive · A6 one room per RFQ · A7 demo clock · A8 notifications are local previews without terms · A9 light theme | This review / `instruction.md` |
| | A10 stack as Diesel [D]; RLS added as a second layer | This review |
| | A11 quote deadline ends free revisions; after it, only answers to a correction request until decide-by | This review |
| | A12 suppliers may submit with blanks; a blank becomes a gap, never a zero | This review |
| | A13 non-selected supplier learns only "not selected" [D] | This review |
| | A14 revisions before a revocation stay in history, not selectable | This review |
| | A15 an expired quote is final: it cannot be revised, extended or selected | This review / `instruction.md` |
| | A16 "Request access" sends nothing in the demo | This review |
| | A17 transition table, gates, database details and build plan are this review's proposals | This review |
| | A18 operator ("control tower") sees metadata only, no prices or terms (stricter than Diesel, per ch. 3) | This review |
| | A19 gaps may be carried into the room with explicit buyer acknowledgement (decided D-2) | This review |
| **Missing** | Original conversation and earlier decisions; original images and PDFs | `README.md` |
| | Product spec, currency, region, delivery terms, tax, insurance, quote firmness | G2–G5 |

---

## 3. The design: case spine, gates and screens

### 3.1 The case spine (how everything connects)

```
                         CASE  PMGT-2027-001   status · responsible · next action · version · open gaps
                           |
     +---------------------+-----------------------------+--------------------------+
     |                     |                             |                          |
    RFQ ──< INVITATION ──1 QUOTE ──< REVISION ──< GAP     COMPARISON SNAPSHOT      ROOM (0..1)
     |        |                  |      |        (freight,  (revision set + figures,   |── participants
     |        |                  |      └──< CORRECTION     server-computed, hashed)   |── agenda (carried gaps)
     |        |                  |           REQUEST              |                    |── thread · private notes
     |        |                  └── status (under_review,        |                    |
     |        |                      correction_requested, ...)   |                    |
     +--------+-----------+-------------------+-------------------+--------------------+
                          |
          every action → workflow.apply(action)  (one transaction)
                          |
           ┌──────────────┼───────────────┬──────────────────┐
        AUDIT EVENT   OUTBOX EVENT     CASE ROW          GATES re-evaluated
        (who, what,   (seq, type,      (status,          (selectable? blocked
         before/after, case version)    responsible,       reason? gaps?)
         reason)          |             next action)
                          ▼
             JARVIS worker (separate program, service token, no DB)
             reads events → proposes tasks/drafts → named human reviews
```

**Engine rule [D][A17]:** no route writes business tables directly. Every action goes through
`workflow.apply(caseId, action, actor, expectedVersion, payload)`, which in **one transaction**: locks the case row,
checks the version (409 if stale), checks permission and gates (404/403/409/422), writes the change, recomputes
status/responsible/next action/gaps, bumps the case version, writes the audit event and the outbox event. Commit or nothing.

**One transition table drives four things [A17]:** the buttons a person sees (`can{}` map, only actions the server
would accept), the API checks, the generated allow/deny tests (T13), and the state diagrams in this review.

### 3.2 Synthetic cast and lot

| Person | Organization (synthetic) | Case role and personal permissions |
|---|---|---|
| Ana Buyer | Ardent Vale Bullion (A) | buyer: create, invite, view quotes, request correction, compare, ask JARVIS, approve JARVIS drafts, open discussion, post, notes |
| Ben Seller | Quillstone Refining (B) | supplier: submit, revise, withdraw own quote, post if selected |
| Bo Finance | Quillstone Refining (B) | member of B **without** a case assignment: sees nothing on the case (proves personal permissions ≠ company) |
| Cara Seller | Velmora Metals (C) | supplier, as Ben |
| Dev Outsider | Tessaro Trading (D) | approved org, not invited: sees nothing |
| Priya Ops | Platform team | operator: control tower, metadata only [A18]; no prices, terms, notes or messages |
| Rui and Rhea | Platform review team | reviewers: later (review queue mocked) |

**Lot (case PMGT-2027-001, RFQ-0001):** gold bars, 1,000.000 g gross, fineness 999.0 ‰, **999.000 fine g**, currency SYN,
Region North, delivery window D5–D9, quote deadline **D2 17:00**, decide by **D4 17:00** (demo clock D0–D9).

**Quotes (synthetic prices, never market prices):**

| Rev | Time | Unit price / fine g | Goods total | Freight | Insurance | Tax | Valid until | Status |
|---|---|---|---|---|---|---|---|---|
| B r1 | D0 14:00 | 50.10 | 50,049.90 | 150.00 | in freight | excluded | D3 17:00 | superseded by r2 |
| B r2 | D1 10:00 | 49.80 | 49,750.20 | 120.00 | in freight | excluded | D3 17:00 | current → not selected |
| C r1 | D1 11:30 | 49.70 | 49,650.30 | **gap** | **gap** | **gap** | D2 12:00 | returned for correction |
| C r2 | D1 16:00 | 49.70 | 49,650.30 | 140.00 | in freight | excluded | D3 17:00 | current → selected |

All amounts in SYN. Known totals: B r2 = 49,870.20 · C r2 = 49,790.30 (79.90 lower). Server computes in decimal.

### 3.3 Gates (control points)

| Gate | Where it runs | Checks | Blocked reason shown (exact text) |
|---|---|---|---|
| G-Eligibility | invite, submit, select | org approved and active; invitation active; membership active; case assignment active | "Supplier organization not active" · "Invitation revoked" · 404 when the actor has no access |
| G-Window | submit, revise, select | before quote deadline: free revisions; after: only answers to a correction, until decide-by [A11] | "Quote deadline passed" · "Decide-by passed" |
| G-Validity | select (and expiry sweep) | current revision `valid_until > now` (server clock) | "Validity ended at D2 12:00" |
| G-Currency | revision | revision's currency and price basis match the RFQ | "Price basis differs from request" |
| G-Completeness | revision → comparison | freight, insurance, tax, price basis present; each blank becomes a **gap** [A12] | not a block: "2 gaps: freight, tax" |
| G-Current | select | revision is the quote's current one, quote `under_review`, not returned or withdrawn | "Replaced by r2" · "Returned for correction" · "Withdrawn by the supplier" |
| G-Freshness | select | the buyer's comparison snapshot equals the live revision set | 409 "A quote changed since you reviewed it" |
| G-Acknowledge | select with open gaps | buyer ticks each open gap; gaps carried into the room agenda [A19, decided D-2] | "Acknowledge 1 open gap to continue" |
| G-Uniqueness | select | no room yet for this RFQ; idempotency key | "Another quote is already selected" |
| G-Boundary | everywhere | no order, payment, title, custody, signature or fee action exists | (no button, no route, no table) |

### 3.4 Screens (desktop; phone notes under each)

Every working screen carries the **case ribbon** and a "SYNTHETIC DEMO" marker:
`PMGT-2027-001 · status · responsible · next action · deadline countdown · v12 · gaps 1`

**Public page (image only here)**
```
+--------------------------------------------------------------------------+
| PMGT 2027                                    [Request access] [Sign in]  |
|  [ sunset-waterfront.png : gold and silver bars, city at sunset ]        |
|  A proposed wholesale quotation service for invited bullion buyers and   |
|  suppliers. Demo with synthetic data.                                    |
|  How it works · Eligibility · Service boundaries · Contact               |
|  Illustration only. Not inventory, not a supplier, not an office.        |
+--------------------------------------------------------------------------+
```
Phone: image first (bars kept in frame), text and buttons below. Request access sends nothing [A16].

**Buyer trade desk (home)** [D]
```
+--------------------------------------------------------------------------------+
| SYNTHETIC DEMO · Ana Buyer · Ardent Vale Bullion (A)            Clock D1 14:00 |
| Trade desk                                                                     |
|--------------------------------------------------------------------------------|
| Case            Status                Responsible     Next action       Gaps   |
| PMGT-2027-001   Quotes under review   Ana (you)       Compare 2 quotes  3      |
|--------------------------------------------------------------------------------|
| JARVIS queue: 2 for you (1 explanation, 1 correction draft)   JARVIS: online   |
| Deadlines: quote deadline in 27 h · C r1 validity ends in 22 h                 |
+--------------------------------------------------------------------------------+
```
Phone: one card per case in the same order. Hidden from Ana: other buyers' cases, suppliers' files and notes.

**Step 1: create the RFQ and invite**
```
+--------------------------------------------------------------------------+
| SYNTHETIC DEMO · Ana Buyer · Ardent Vale Bullion (A)       Clock D0 09:00 |
| PMGT-2027-001 · Draft · Ana · Publish request · v1                        |
|--------------------------------------------------------------------------|
| LOT                      | DELIVERY                  | INVITATIONS       |
| Metal [Gold bars]        | Region [Region North]     | [x] Quillstone (B)|
| Gross [1,000.000] g      | Window [D5] to [D9]       | [x] Velmora (C)   |
| Fineness [999.0] ‰       | Currency [SYN]            | [ ] Tessaro (D)   |
| Fine g 999.000 (server)  | Quote deadline [D2 17:00] | approved orgs only|
|                          | Decide by      [D4 17:00] |                   |
|--------------------------------------------------------------------------|
| Preview as supplier: lot, delivery, deadlines. Never the invite list.    |
| [Save draft]  [Publish to 2 suppliers as Ardent Vale Bullion (A)]        |
+--------------------------------------------------------------------------+
```
Publishing a material change later supersedes this version (ch. 4). Hidden from Ana: suppliers' verification files.
Phone: groups stack Lot → Delivery → Invitations.

**Step 2: suppliers quote privately**
```
+--------------------------------------------------------------------------+
| SYNTHETIC DEMO · Cara Seller · Velmora Metals (C)          Clock D1 11:30 |
| PMGT-2027-001 · Invited to quote · Cara (you) · Submit your quote        |
|--------------------------------------------------------------------------|
| From Ardent Vale Bullion · Gold bars 999.000 fine g · Region North · SYN |
| Quote deadline D2 17:00 (29.5 h)                                           |
| Price basis [per fine gram]   Unit price [49.70] SYN                     |
| Goods total 49,650.30 SYN (server)                                       |
| Freight [      ]  ! will show as a GAP to the buyer                      |
| Insurance [ - ]   ! GAP        Tax status [ - ]  ! GAP                   |
| Valid until [D2 12:00]                                                   |
| [Submit revision 1 as Velmora Metals (C)]                                |
+--------------------------------------------------------------------------+
```
```
+--------------------------------------------------------------------------+
| SYNTHETIC DEMO · Ben Seller · Quillstone Refining (B)      Clock D1 10:00 |
| PMGT-2027-001 · Quote under review · Ana (buyer) · Waiting for the buyer |
|--------------------------------------------------------------------------|
| YOUR QUOTE  r2 draft: 49.80 SYN/fine g · goods 49,750.20 · freight 120.00|
| Insurance in freight · tax excluded · valid until D3 17:00 · no gaps     |
| History: r1 D0 14:00 (50.10, freight 150.00) → superseded on submit      |
| [Submit revision 2 as Quillstone (B)]  [Withdraw quote as Quillstone (B)]|
+--------------------------------------------------------------------------+
```
After the room opens, Ben's ribbon reads `PMGT-2027-001 · Not selected · — · none`, with no winner or price. Hidden from each supplier: whether others were invited, any other
price, any other supplier's name, the buyer's notes. Bo Finance (B, no assignment) sees "No cases". Phone: one column.

**Step 3: compare, with the gap**
```
+--------------------------------------------------------------------------------+
| SYNTHETIC DEMO · Ana Buyer · Ardent Vale Bullion (A)            Clock D1 14:00 |
| PMGT-2027-001 · Quotes under review · Ana · Compare and decide · v9 · gaps 3   |
|--------------------------------------------------------------------------------|
|                    | Quillstone (B) r2            | Velmora (C) r1               |
| Price basis        | per fine g                   | per fine g                   |
| Unit price         | 49.80 SYN                    | 49.70 SYN                    |
| Goods total        | 49,750.20 SYN                | 49,650.30 SYN                |
| Freight            | 120.00 SYN                   | GAP · not stated             |
| Insurance          | in freight                   | GAP · not stated             |
| Tax status         | excluded                     | GAP · not stated             |
| Known total        | 49,870.20 SYN                | cannot total (3 gaps)        |
| Valid until        | D3 17:00                     | D2 12:00 (22 h)              |
| Selectable         | yes                          | yes, with 3 gaps to acknowledge |
| History            | r1 superseded D1 10:00       | r1 current                   |
|--------------------------------------------------------------------------------|
| As Ardent Vale (A): [Ask JARVIS to explain] [Request missing information from C]|
| As Ardent Vale (A): [Open discussion with B …]  [Open discussion with C …]      |
| Opening a discussion does not accept a quote, place an order or move funds.    |
| It is not intended to form a contract (legal effect open, pending review).     |
+--------------------------------------------------------------------------------+
```
No ranking, no all-in figure for C (ch. 6). Gaps use text and icon, not colour alone. Hidden from Ana: suppliers' files,
notes, drafts. Phone: one card per quote, same row order, gaps keep their row.

**Step 4: JARVIS explains and drafts the correction**
```
+--------------------------------------------------------------------------+
| SYNTHETIC DEMO · SIMULATED JARVIS · rule-based · not advice              |
| Task: comparison explanation · source: snapshot S-3 = {B r2, C r1}       |
| Status: current (turns "out of date" if B or C changes)                  |
|--------------------------------------------------------------------------|
| 1. Same basis (per fine gram) and currency (SYN).            [B r2][C r1]|
| 2. C's goods total is 99.90 SYN lower.                        [B r2][C r1]|
| 3. C left freight, insurance and tax status blank: 3 gaps.   [C r1]      |
| 4. B's known total 49,870.20 SYN includes freight and insurance. C is    |
|    lower only if its freight plus insurance is under 219.90 SYN and tax  |
|    status is the same.                                       [B r2][C r1]|
| 5. B revised: 50.10 → 49.80 per fine g; freight 150.00 → 120.00.         |
|                                                              [B r1→r2]   |
| 6. C r1 validity ends D2 12:00, before the quote deadline.   [C r1]      |
|--------------------------------------------------------------------------|
| DRAFT for your review (from JARVIS 02, to Cara Seller, Velmora):         |
| "Please state freight, insurance and tax status for RFQ-0001.            |
|  Your revision 1 is kept unchanged."                     [source: C r1]  |
| Reviewer: Ana Buyer (A) [Edit] [Approve and request correction as A] [Reject] |
+--------------------------------------------------------------------------+
```
JARVIS never recommends a supplier, never sends anything itself, never calculates (server figures only). Approving creates
the correction request **through the engine** (one transaction) and one local notification preview. Hidden from JARVIS:
notes, room messages, verification files and anything Ana may not read. Phone: list with chips.

**Correction loop (Cara)**
```
+--------------------------------------------------------------------------+
| SYNTHETIC DEMO · Cara Seller · Velmora Metals (C)          Clock D1 14:15 |
| PMGT-2027-001 · Correction requested · Cara (you) · Submit revised quote |
|--------------------------------------------------------------------------|
| Buyer's reason: "Please state freight, insurance and tax status."        |
| Your r1 is kept as submitted (returned, not selectable).                 |
| r2:  Freight [140.00] SYN  Insurance [in freight]  Tax [excluded]        |
|      Valid until [D3 17:00]   (other fields copied from r1, editable)    |
| [Submit revision 2 as Velmora Metals (C)]                                |
+--------------------------------------------------------------------------+
```
Hidden from Cara: the buyer's reasons for other suppliers, the comparison, JARVIS explanations, anything about B.
Phone: one column; the reason sits above the fields.

After r2: JARVIS writes a **revision comparison** task for Ana ("C r1 → r2: freight, insurance and tax added; price
unchanged") and the comparison explanation for S-3 turns **out of date**; a new one for S-4 = {B r2, C r2} reads:
"Both totals known. C r2 49,790.30 SYN is 79.90 lower than B r2 49,870.20 SYN. Both exclude tax." No recommendation.

**Step 5: open discussion (with gate checks)**
```
+------------------------------------------------------------------+
| SYNTHETIC DEMO                                                    |
| Open discussion with Velmora Metals (C)?                          |
| As: Ardent Vale Bullion (A) · Quote C r2 · valid to D3 17:00      |
| Snapshot S-4 · checked just now: current, valid, no gaps          |
| - Opens one private room for you and Velmora only.                |
| - Closes RFQ-0001 to new quotes. Quillstone is told "not          |
|   selected", with no winner or price.                             |
| - Does NOT accept the quote, sign, order or move funds.           |
|   Not intended as a contract (legal effect open).                 |
| [Cancel]                                  [Open discussion]       |
+------------------------------------------------------------------+
```
Had Ana chosen C r1, the dialog would list the 3 gaps with a tick box each, and they would become agenda items in the room.
```
+--------------------------------------------------------------------------+
| SYNTHETIC DEMO · Room PMGT-2027-001 · Ardent Vale (A) <-> Velmora (C)    |
| Discussion open · next: agree terms outside the platform · v14           |
|--------------------------------------------------------------------------|
| SELECTED: C r2 snapshot (read-only)    | AGENDA                          |
| PARTICIPANTS: Ana (A), Cara (C)        | ☐ Assay certificate format      |
| THREAD                                 | ☐ Tax treatment (both "excluded")|
| Ana: Can you confirm assay format?     | PRIVATE NOTES (your org only)   |
| [Message as Ardent Vale (A)]           | [note …]                        |
| Later: files, milestones, disputes, holds                                |
+--------------------------------------------------------------------------+
```
Hidden from Ana and Cara: the other side's private notes, B's quote, anything outside this case. Ben sees
"PMGT-2027-001: closed by buyer · Not selected". Dev and Bo see nothing. No button can accept, sign, order, pay or transfer.
Cara's view of the same room is identical except the header ("Velmora (C) <-> Ardent Vale (A)"), her own private notes,
and her button "Message as Velmora (C)". Either participant can add an agenda item (`room.agenda.add`) or mark one resolved.
Phone: participants collapse to the header; agenda and notes become tabs.

**Operator control tower (Priya, metadata only)** [A18]
```
+--------------------------------------------------------------------------------+
| SYNTHETIC DEMO · Priya Ops · Platform team                     Clock D1 14:00 |
| Case            Status               Responsible   Deadline     Gaps  Stalled |
| PMGT-2027-001   Quotes under review  Ana (A)       D2 17:00     3     no      |
| JARVIS: online · events behind 0 · drafts pending 2 · delivery failures 0      |
| Denied requests (24 h): 6  [view audit metadata]                               |
| [Pause JARVIS] [Resume JARVIS]      No prices, terms, notes or messages here.  |
+--------------------------------------------------------------------------------+
```
Hidden from Priya: prices, quote terms, gaps' content, comparison, JARVIS text, room thread and notes. She reads a database
view `case_metadata` only. Phone: one card per case; JARVIS health as a header line.

---

## 4. Permissions, workflow states and database rules

### 4.1 Permissions [P ch. 3, D, A17]

Authority = active membership in an approved org **and** an active case assignment with the permission string **and** the
gates. Deny by default; hidden records return 404 (ch. 5).

| Action / resource | Ana (buyer) | Ben, Cara (supplier) | Bo (B, no assignment) | Dev (D) | Org admin | Priya (operator) | Revoked person |
|---|---|---|---|---|---|---|---|
| Create, edit, publish RFQ | yes | – | – | – | – | – | – |
| See RFQ terms | yes | if invited | 404 | 404 | only with a case assignment | metadata only | 404 |
| See invitation list | yes | own invitation only | 404 | 404 | – | count only | 404 |
| Submit, revise, withdraw quote | – | own org's quote, gates permitting | – | – | – | – | refused |
| See quote revisions | all on own RFQ | own org's only | 404 | 404 | – | – | 404 |
| Request correction | yes | – | – | – | – | – | – |
| Comparison | yes | – | – | – | – | – | – |
| JARVIS: explanation, revision comparison | yes | own completeness flags only | – | – | – | health and counts | – |
| JARVIS: approve a draft | named reviewer only | named reviewer only | – | – | – | – | – |
| Open discussion | yes, once | – | – | – | – | – | – |
| Room thread | participant | participant if selected | – | – | – (no implicit access) | – | 404 |
| Private notes | own org's participants | own org's participants | – | – | – | – | – |
| Revoke member | – | – | – | – | own org only | – | – |
| Revoke invitation or participant | own RFQ/room | – | – | – | – | – | – |
| Pause/resume JARVIS | – | – | – | – | – | yes | – |
| Audit view | own org's actions on own case | own org's actions | – | – | own org | metadata (actor, action, time, result) | – |
| Orders, payments, title, custody, fees | **do not exist** | | | | | | |

### 4.2 Workflow states [A17, on P ch. 4 and D]

**Case status (shown in the ribbon; computed by the engine)**

| Case status | Responsible | Next action (button for that person only) |
|---|---|---|
| Draft | Buyer | Publish request |
| Request issued | Invited suppliers | Submit your quote |
| Quotes under review | Buyer | Compare and decide · Request missing information |
| Correction requested | That supplier | Submit revised quote |
| Revised quote under review | Buyer | Compare and decide |
| Discussion open | Buyer and selected supplier | Discuss; close with a reason |
| Closed / Expired / Cancelled / Superseded | — | none |

**RFQ:** `draft → open → closed_selected | expired | cancelled | superseded`. Inside `open`: phase "quoting" until the
quote deadline, then "deciding" until decide-by [A11]. Expired = decide-by passed without a room, or no current valid quote.

**Invitation:** `active → quoted → (closed | revoked)`; `active → revoked`. Revoked is final.

**Quote** (status on `quotes`; every revision row immutable) [D]:
```
under_review ──buyer requests correction──▶ correction_requested ──supplier submits r(n+1)──▶ under_review
under_review ──supplier submits r(n+1) before deadline──▶ under_review (r(n) superseded)
under_review | correction_requested ──supplier withdraws──▶ withdrawn
under_review | correction_requested ──current valid_until passes──▶ expired (sweep + check at use; final [A15])
under_review ──buyer opens discussion──▶ selected        (others ──▶ not_selected)
```
**Gap:** `open → closed_by_revision | acknowledged_into_room`. A gap belongs to a revision field; a new revision that fills
the field closes it.

**Comparison snapshot (step 3):** immutable row; `current` or `stale` is **computed** (its hash vs the live revision set), never stored.

**JARVIS task / draft (step 4)** [D]: task `open → done | dismissed`; draft
`pending → approved | rejected | noted | superseded | blocked`. A draft is `superseded` when its source changes, `blocked`
when the recipient lost access at approval time.

**Room (step 5):** `open → closed (both sides, with reason)`; participant `active → revoked`; agenda item
`open → resolved` (added by a participant or carried from an acknowledged gap). Milestones, disputes and holds: later.

### 4.3 Database rules (PostgreSQL / PGlite) [P ch. 5–6, D, A17]

| Rule | Enforced by |
|---|---|
| Case spine | `cases (id text PK 'PMGT-2027-NNN', status, responsible_user_id, next_action, version int, open_gaps int)`; every business table has `case_id` FK |
| One RFQ per case | `rfqs.case_id UNIQUE` |
| Company authority | `memberships (user_id, org_id, permissions text[], status)`: `rfq.create` (lets a buyer open a case, which creates her buyer assignment in the same transaction), `members.revoke` for org admins, own org only [D] |
| Platform authority | `platform_grants (user_id, permission)` with `tower.view`, `jarvis.pause` for Priya; valid only with an active membership in the platform org [D] |
| Personal authority | `case_assignments (case_id, user_id, org_id, role, permissions text[], status, expires_at)`, `UNIQUE (case_id, user_id)`; FK `(user_id, org_id)` → memberships |
| Approved orgs only | Trigger on `invitations` and `quote_revisions` insert: org `approved`, membership active |
| Invite before the quote deadline | Trigger on `invitations`: RFQ `open`, `now_demo() < quote_deadline` |
| One invitation per supplier | `UNIQUE (rfq_id, supplier_org_id)` |
| One quote per invitation | `quotes.invitation_id UNIQUE`; `quotes (status, current_revision_no)` |
| Revisions immutable | `UNIQUE (quote_id, revision_no)`; trigger refuses UPDATE/DELETE (also on corrections, snapshots, rooms' selected revision, audit) [D] |
| Revision window | Insert trigger (all times via `now_demo()`): quote not `expired`/`withdrawn`/`selected`; before `quote_deadline` any time; after it only if quote `correction_requested` and before `decide_by` |
| Units | `CHECK (gross_g > 0)`, `CHECK (fineness > 0 AND fineness <= 1000)`; `numeric(14,3)` g, `numeric(5,1)` ‰ |
| Money decimal | `numeric(20,2)` totals, `numeric(20,4)` unit prices; `(rfq_id, currency)` FK to `rfqs (id, currency)` |
| Unknown ≠ zero | freight, insurance, tax nullable; `gaps (revision_id, field, status)` row per blank, `UNIQUE (revision_id, field)` |
| Correction once per revision | `correction_requests.revision_id UNIQUE`, reason `NOT NULL` [D] |
| Snapshot integrity | `comparison_snapshots (case_id, revision_ids uuid[], figures jsonb, hash)`; `UNIQUE (case_id, hash)` |
| One room per RFQ | `rooms.rfq_id UNIQUE`; `(selected_revision_id, rfq_id)` FK to `quote_revisions (id, rfq_id)`; `snapshot_id` FK; `CHECK (buyer_org_id <> supplier_org_id)` |
| Idempotency | `idempotency_keys (actor_id, action, key) UNIQUE` with payload hash and result |
| Optimistic control | every write carries `expected_version`; engine compares with `cases.version` under `FOR UPDATE` |
| Tenant isolation (second layer) | RLS with `app.user_id`/`app.org_id`: rows visible via case assignment; supplier rows only where `supplier_org_id = app.org_id` and invitation not revoked; rooms and messages only via active `room_participants.user_id`; notes only to participants of `author_org_id`; audit rows where `actor_org_id = app.org_id` and the reader has an assignment on that case |
| Audit + outbox atomic | `audit_events` and `outbox_events (seq bigserial, type, case_id, case_version)` written by the engine in the same transaction [D] |
| JARVIS isolation | JARVIS has no DB login; `service_tokens` (hash only); `jarvis_event_acks (event_id PK)`; `jarvis_tasks UNIQUE (source_key, kind)`; `jarvis_drafts (reviewer_user_id NOT NULL, audience_user_id)`, `UNIQUE (task_id, audience_user_id)`; approve only when actor = reviewer and reviewer still has case access [D] |
| Operator metadata only | Operator role has SELECT only on view `case_metadata` (case id, status, responsible, deadlines, gap count, version) and `audit_metadata` (actor, action, time, result); no grant on quote, room, note or JARVIS text tables [A18] |
| Demo clock | `demo_clock (offset)` read by `now_demo()`; all gates use it; reset restores seed |
| No trade, funds, custody | No order, payment, wallet, escrow, title, signature or fee tables or routes exist |

**The "Open discussion" transaction (engine action `room.open`)**
1. `SELECT … FROM cases WHERE id = $1 FOR UPDATE`; compare `expected_version` (409).
2. Idempotency key: same payload → return stored room; different payload → 409.
3. G-Eligibility, G-Window (decide-by), G-Current, G-Validity, G-Freshness (snapshot hash = live set), G-Uniqueness.
4. G-Acknowledge: every open gap of the revision is in the request's acknowledged list (422 otherwise).
5. Insert room, two participants, agenda items from acknowledged gaps; quote → `selected`, others → `not_selected`,
   invitations → `closed`, RFQ → `closed_selected`; case → "Discussion open", responsible both, version + 1.
6. Audit events, outbox events (`room.opened`, `quote.not_selected` without price or winner), idempotency result. Commit.

### 4.4 Event catalogue (what connects to what)

| Event (outbox) | Emitted by | Case status after | JARVIS reacts | Preview notification |
|---|---|---|---|---|
| `rfq.published` | Ana | Request issued | deadline watch scheduled | invited suppliers: "You are invited" (no other names) |
| `quote.submitted` / `quote.revised` | Ben, Cara | Quotes under review / Revised quote under review | 02 completeness check; 04 revision comparison; explanations → out of date | Ana: "New quote revision" (no price) |
| `correction.requested` | Ana (via draft approval or directly) | Correction requested | pending correction drafts for that revision → superseded | Cara: reason only |
| `quote.withdrawn` / `quote.expired` | Ben, Cara / sweep | unchanged; Request issued if no quote is left before the deadline; RFQ `expired` if none is left after it | explanations → out of date | Ana |
| `quote.not_selected` | engine in `room.open` | Not selected (that supplier's view) | queue cleared for that supplier | that supplier: "Not selected" (no winner, no price) |
| `rfq.expired` / `rfq.cancelled` / `rfq.superseded` | sweep / Ana / Ana | Expired / Cancelled / Superseded | tasks for the RFQ → dismissed | invited suppliers: status only |
| `gap.acknowledged` | engine in `room.open` | unchanged | none | none |
| `room.agenda.added` / `room.message.posted` / `room.closed` | participants | unchanged / unchanged / Closed | (room summary later) | other participant: "New message" (no text) |
| `jarvis.draft.approved` / `jarvis.draft.rejected` | named reviewer | unchanged | approved: one notification preview | audience: preview |
| `invitation.revoked` / `membership.revoked` | Ana / org admin | unchanged | drafts to that person → blocked | none |
| `room.opened` | Ana | Discussion open | queue cleared for the RFQ | Cara: "Discussion opened"; Ben: "Not selected" |
| `participant.revoked` | Ana | unchanged | none | none |
| `jarvis.paused` / `resumed` | Priya | unchanged | worker stops reading / catches up from cursor | none |

---

## 5. Ordered build plan (milestones for later jobs) [A17]

Each milestone is one job with its own prompt file (`/write-prompt-file`), one commit per step, up/down migrations,
rebuildable seed. Rollback = revert the milestone's commits and run down-migrations; the demo database can be reset.

| # | Milestone | Journey | Permissions | Data | Failure states | Tests | Rollback |
|---|---|---|---|---|---|---|---|
| m1 | **Spine**: setup on Windows, identity, persona switcher, orgs, memberships, case assignments, workflow engine, audit, outbox, demo clock, public page | Pick persona; see empty trade desk; public page | membership + assignment checks; org admin revoke | users, orgs, memberships, cases, case_assignments, audit, outbox, demo_clock | stale version 409; revoked 404 | T5, T13 (engine harness), T14, T21, T22 | drop database; revert |
| m2 | **RFQ and quotes**: draft, publish, invite, submit, revise, withdraw, expiry sweep, supplier views | Steps 1–2 | buyer, supplier strings; gates Eligibility, Window, Currency | rfqs, invitations, quotes, quote_revisions, gaps | after deadline 409; revoked 404; currency 422 | **T1**, **T2**, **T3** (supplier), T6, T10, T23, T25, T26 | down-migration |
| m3 | **Compare and correct**: snapshots, gaps, correction requests, blocked reasons | Step 3 + correction loop | buyer only; supplier answers | comparison_snapshots, correction_requests | gap → no total; correction twice 409 | T7, T9, T18, T24 | down-migration |
| m4 | **Open discussion and room**: engine action `room.open`, agenda, thread, notes, revocation, not-selected | Step 5 | buyer once; participants by user | rooms, participants, agenda, messages, notes, idempotency | race 409; retry same room; gap not acknowledged 422 | **T4**, T11, T12, T19, **T3** (room) | down-migration |
| m5 | **JARVIS (simulated)**: separate worker, service token, event cursor, agents 02 and 04, deadline watch, drafts, approval, pause/resume, operator tower | Step 4 | reviewer per draft; operator metadata | service_tokens, event_acks, tasks, drafts, notifications | replay → no duplicate; recipient lost access → blocked; JARVIS off → rest works | T8, T15, T16, T17, T20, T1 (JARVIS) | stop worker; down-migration |
| m6 | **Release check**: full walkthrough on your PC, both databases | All | — | — | any failure blocks your yes | all; report what ran vs simulated | not merged |

**Later (named, not in the demo):** file sharing and scanning, exports, room milestones and closure acknowledgements,
disputes and holds, real review queue with two reviewers, a real AI model behind JARVIS, specialists beyond 02 and 04,
memberships and billing, deployment. Each needs its own approval (ch. 9–10).

### 5.1 The four required tests

**T1 Quote privacy.** With B and C quoted: Ben (B) and Cara (C) each see only their own quote on every surface: trade desk,
case page, search ("Velmora", "49.70"), direct link to the other's quote/revision/gap/correction id (404), notification
previews (no price, no other name), JARVIS (no explanation or comparison tasks; another org's task id → 404), audit view
(own org's actions only), room (Ben never sees the room). Bo (B, no assignment) and Dev (D): 404 everywhere, empty lists.
Repeated at database level with RLS: query as each org returns 0 foreign rows. Priya: no price or term on any operator screen.

**T2 Expired offers.** Variant run without the correction (C r1 stays current), clock moved to D2 12:01: the quote turns
`expired`; ribbon and comparison show "Validity ended at D2 12:00"; `room.open` on C r1 → 409, no room row; explanation →
out of date; Cara's attempt to submit r2 → 409 "Quote expired" (an expired quote is final [A15]). Separately: after D2 17:00
a free revision by Ben → 409 unless a correction is open; after D3 17:00 B r2 is not selectable; after D4 17:00 nothing is.

**T3 Revoked access.** (a) Ana revokes C's invitation: Cara's next request → 404; C's revisions stay in history, not
selectable; pending JARVIS drafts to Cara → blocked. (b) B's org admin revokes Ben's membership: next request → 404.
(c) In an open room Ana revokes Cara as participant: next read or post → 404; queued previews dropped. (d) Another C member
and C's org admin cannot read the room (404).

**T4 Duplicate room creation.** (a) Two `room.open` requests (B r2, C r2) at the same moment on PostgreSQL: one room, the
other 409. (b) Winner retried with the same key and payload: same room, no new audit. (c) Same key, different payload: 409.
(d) Same key twice at once: one room, both answers carry its id. Check `count(*) FROM rooms WHERE rfq_id = …` = 1.

**Further tests:** T5 outsider and unassigned member isolation · T6 units (1,000 g × 999.0 = 999.000; 0 and 1000.1 rejected) ·
T7 gap: no all-in total, no ranking · T8 JARVIS citations equal snapshot revisions; out of date after change · T9 correction
loop: r1 kept and returned, r2 closes gaps, revision comparison task created once · T10 revision window rules · T11 no trade
path (no routes or tables) · T12 private notes and participant-only room · T13 transition table: every action has a generated
allowed test and a denied test per other role · T14 atomicity: injected failure after the change and before the outbox
leaves nothing written · T15 JARVIS crash after task saved and before ack: restart gives one task, one draft · T16 JARVIS
token rejected on `/api` and pages; context excludes notes, room messages and other orgs' data · T17 JARVIS paused: all
five steps still work by hand · T18 stale snapshot: B revises after Ana loaded S-3 → `room.open` 409 · T19 opening with
C r1 needs all 3 gaps acknowledged; they appear as agenda items · T20 operator sees metadata only · T21 accessibility,
keyboard, 390 px · T22 revocation mid-session takes effect on the next request · T23 currency or price basis differs from the request → 422 · T24 selecting a superseded (B r1), returned (C r1 after correction) or withdrawn revision → 409 with its blocked reason (ch. 9) · T25 supplier organization suspended → its quote not selectable, its submit refused · T26 invite rules: only approved orgs, one invitation per supplier, none after the quote deadline, D never visible to B or C.

**Coverage of the five steps** (sketch · states · tests): Step 1 → RFQ screen · RFQ, invitation · T6, T26 · Step 2 → supplier
screen · quote, gap · T1, T2, T3 · Step 3 → comparison · snapshot, gap · T7, T18 · Step 4 → JARVIS panel and correction loop ·
task/draft, correction · T8, T9, T15 · Step 5 → dialog and room · room, participant · T4, T11, T19, T3.

---

## 6. Eight workspaces and 16 JARVIS specialists (planning targets) [E][P]

| Workspace | Demo? | Why |
|---|---|---|
| Buyer desk | **Needed** | Steps 1, 3, 4, 5; trade desk home |
| Supplier desk | **Needed** | Step 2 and the correction loop |
| Deal room | **Needed** (thread, agenda, notes) | Step 5; milestones later |
| Organization console | **Needed, minimal** | Member revocation (T3) |
| Operations desk | **Needed, minimal** as the control tower | Metadata, JARVIS health, pause/resume (control) |
| Review queue | Later (mocked) | No real verification in a synthetic demo |
| Billing desk | Later (disabled) | Pricing and commissions open |
| Platform console | Later (seed + demo panel stand in) | No operators beyond Priya |

| # | Specialist | Demo? | Why |
|---|---|---|---|
| 02 | Specification | **Needed, simulated** as completeness check and correction draft | Turns blanks into gaps (step 4) |
| 04 | Comparison | **Needed, simulated** | Explanation and revision comparison (step 4) |
| 01 Intake, 03 Discovery | Later | Form entry, two named suppliers |
| 05–08 Org review, identity, screening, provenance | Later | Need real evidence and reviewers |
| 09 Room summary | Later (first after demo) | Few messages in demo |
| 10 Translation | Later | English only |
| 11 Logistics, 12 Disputes | Later | Delivery and disputes later |
| 13 Membership, 14 Billing, 15 Analytics, 16 Support | Later | No plans, billing, usage or approved guidance yet |

The orchestrator itself (event cursor, deadline watch, draft routing) is in the demo as plumbing, not a specialist.

---

## 7. Open items (not decided here)

- **Pricing** and any market price or benchmark: OPEN. Demo prices are synthetic SYN.
- **Commissions**: OPEN; deferred (ch. 2). Diesel's fee arrangement does not carry over.
- **Legal obligations**: OPEN, including any effect of "Open discussion", intermediary role, KYB/KYC/AML, data protection.
- **Launch jurisdictions**: OPEN. Synthetic region only.

---

## 8. The three decisions to make first

**Decided by you on 5 Dec 2026 (08:58): D1 yes, D2 yes, D3 as recommended.** See `decision-log.md` D-1 to D-3.

| # | Decision | Recommended | If you choose differently |
|---|---|---|---|
| D1 | One discussion room per request, or several in parallel? | **One** (ch. 4): it closes the request and keeps T4 simple | Several: `UNIQUE (rfq_id, supplier_org_id)` on rooms, a separate "close request" action, not-selected notices only at close, each room hidden from the other supplier |
| D2 | May the buyer open a discussion on a quote with gaps? | **Yes, with acknowledgement**: each gap ticked and carried into the room agenda | Hard gate: quotes with gaps are not selectable until corrected; G-Acknowledge and agenda carry-over disappear; T19 becomes "blocked: 3 gaps" |
| D3 | Reuse the Diesel app's code, or only its conventions? | **Conventions only, fresh code**: same stack and patterns, no contract, signature, invoice, payment or fee modules | Fork Diesel: faster start, but its settlement and brokerage code must be removed and re-tested, and the two projects stop being independent |

**Further decisions, less urgent:** sealed bids vs as received (A5); operator sees metadata only (A18) or more, as in Diesel.

**Stop point:** the review ends here. No application code, packages, paid services or deployment until your feedback.
