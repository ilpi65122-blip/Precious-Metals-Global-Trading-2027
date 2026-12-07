# API contract (m1 Spine + m2 Requests and quotes + m3 Compare and correct)

SYNTHETIC DEMO. Local only (`http://localhost:3027`). Design source: `milestones/m0-demo-design/DESIGN-REVIEW.md`
3.1, 4.1, 4.2, 4.3, 4.4. Rules source: `Precious-Metals-Global-Trading-2027/BLUEPRINT.md` ch. 3 and 5.

## 1 Who is who (seed)

Sign-in is a persona switcher (no passwords): `POST /sign-in` with form field `persona`. The session is a signed
cookie `pmgt_session` (HttpOnly, SameSite=Lax) holding the user id and the active organization id.

| Persona key | Name | Organization (letter) | Membership title | Membership permissions | Platform grants |
|---|---|---|---|---|---|
| `ana` | Ana Buyer | Ardent Vale Bullion (A) | Buyer | `rfq.create` | – |
| `ben` | Ben Seller | Quillstone Refining (B) | Supplier | `quote.submit` | – |
| `bo` | Bo Finance | Quillstone Refining (B) | Finance | (none) | – |
| `bea` | Bea Admin | Quillstone Refining (B) | Organization admin | `members.revoke` | – |
| `cara` | Cara Seller | Velmora Metals (C) | Supplier | `quote.submit` | – |
| `dev` | Dev Outsider | Tessaro Trading (D) | Supplier | `quote.submit` | – |
| `priya` | Priya Ops | PMGT Platform (P) | Operator, Platform team | (none) | `tower.view`, `demo.control`, `jarvis.pause` |
| `rui` | Rui Reviewer | PMGT Platform (P) | Reviewer, Platform review team | (none) | `review.queue` |
| `rhea` | Rhea Reviewer | PMGT Platform (P) | Reviewer, Platform review team | (none) | `review.queue` |

All organizations are `approved`. No case exists in the seed. The demo clock starts at **D0 09:00**.
`quote.submit`, `jarvis.pause` and `review.queue` do nothing in m1 (m2, m5 and later).

## 2 The engine

Every change goes through one function:

```
workflow.apply({ caseId, action, actor, expectedVersion, payload, idempotencyKey })
```

In **one transaction**: idempotency lookup → lock the target row `FOR UPDATE` (the case; for actions without a case:
the membership, the demo clock, or the case counter for `case.open`) → visibility (404) → version check (409) →
permission (403) → state (409) → input (422) → write the change → recompute status / responsible / next action /
gaps → bump the version → one audit event (`result = ok`) → one outbox event → store the idempotency result →
commit. Any error rolls everything back.

A refused action (403, 404, 409, 422) writes **one** audit event with `result = denied`, the status code and a reason
code, in its own transaction, and no outbox event. An unexpected error (500, including the injected test fault) writes
nothing.

Check order matters for tests: a stale version on a case you cannot see is 404, not 409.

### 2.1 Transition table (also drives the buttons: `can{}`)

| Action | Target (locked row) | Who may (role) | From state | To state | Payload | Version checked against | Outbox type |
|---|---|---|---|---|---|---|---|
| `case.open` | case counter (new case) | membership with `rfq.create` in an approved trading org (Ana) | – | case `Draft`, version 1; buyer assignment for the actor in the same transaction | `{}` | none (send `expectedVersion: null` or omit) | `case.opened` |
| `case.cancel` | case | active case assignment with `case.cancel` (the buyer, Ana) | `Draft` | `Cancelled` (final), version + 1 | `{ reason?: string ≤ 500 }` | `cases.version` | `case.cancelled` |
| `membership.revoke` | membership (`payload.membershipId`) | membership with `members.revoke` in the **same** org as the target (Bea for B) | membership `active` | `revoked`, membership version + 1; that person's case assignments in that org → `revoked` | `{ membershipId: uuid, reason: string 1–500 }` | `memberships.version` | `membership.revoked` |
| `clock.advance` | demo clock | platform grant `demo.control` (Priya) | – | `current_at + hours`, clock version + 1 | `{ hours: integer 1–240 }` or `{ minutes: integer 1–14400 }` (not both). m2: the expiry sweep runs inside it (section 6.4) | `demo_clock.version` | `clock.advanced` |
| `demo.reset` | whole database (**not** through the engine) | platform grant `demo.control` (Priya) | – | database rebuilt from migrations + seed | `{}` | none | none. The old audit history is gone; the new history starts with one `demo.reset` audit event (result `ok`, actor Priya, or no actor for `npm run demo:reset`) |

`demo.reset` is permission-checked with the same `can{}` table; a refused reset writes a `denied` audit event like
any other refused action.

Case status after an action, with responsible and next action (design review 4.2, m1 part):

| Status | Responsible | Next action (text) | Deadline | Gaps |
|---|---|---|---|---|
| `Draft` | the buyer (Ana) | `Publish request` (m2: the request form on the case page) | `—` | 0 |
| `Cancelled` | — | `none` | `—` | 0 |

### 2.2 Error answers

All JSON errors: `{ "error": { "status": 404, "code": "not_found", "message": "Not found" } }` and nothing else.

| Status | Codes | When |
|---|---|---|
| 404 | `not_found` | case not visible to the actor (no active assignment); membership in another org; not signed in; revoked member (every `/api/*` and `/cases/*` request); tower routes for anyone without `tower.view` |
| 403 | `forbidden` | the actor can see the target but lacks the permission (e.g. Bo or Dev calling `case.open`; Bo calling `membership.revoke` in his own org; anyone but Priya calling `clock.advance` or `demo.reset`) |
| 409 | `stale_version`, `invalid_state`, `idempotency_conflict` | expected version ≠ current; action not allowed from the current state (cancel a cancelled case, revoke a revoked membership); same idempotency key with a different payload |
| 422 | `invalid_input` | unknown action, bad payload (missing or too long reason, hours not an integer 1–240, missing `expectedVersion` where required), revoking your own membership |

### 2.3 Idempotency

Optional `idempotencyKey` (string 1–100) in the action body. Scope: (actor, action, key). Payload hash =
SHA-256 of the canonical JSON of `{ caseId, expectedVersion, payload }`. Same key and same hash → the stored
result with the stored status, **no** new audit or outbox event. Same key, different hash → 409
`idempotency_conflict` (audited as denied). Only successful results are stored.

## 3 JSON routes

All JSON routes need a signed-in, active person; otherwise 404 `not_found`.

| Method and path | Who | Answer |
|---|---|---|
| `GET /api/me` | anyone signed in | `{ user: { id, personaKey, name }, org: { id, letter, name, kind }, membership: { id, title, permissions, status }, platformGrants: string[], can: { openCase, revokeMembers, advanceClock, resetDemo, viewTower } }` |
| `GET /api/clock` | anyone signed in | `{ label: "D0 09:00", day: 0, time: "09:00", at: ISO string, version }` |
| `GET /api/cases` | anyone signed in | `{ cases: [ { id, status, responsible, nextAction, deadline: null, version, gaps } ] }` — only cases with an active assignment; `[]` = "No cases" |
| `GET /api/cases/:id` | assigned person | `{ case: { id, status, responsible, nextAction, deadline, version, gaps }, can: { cancel: boolean } }`; others 404 |
| `GET /api/cases/:id/audit` | assigned person | `{ events: [ { id, at, actor, actorOrg, action, caseVersion, result, statusCode, reasonCode } ] }` — own org's events on that case only; others 404 |
| `GET /api/cases/:id/events` | assigned person | `{ events: [ { seq, type, caseId, caseVersion, createdAt } ] }`; others 404 |
| `GET /api/org/members` | membership with `members.revoke` | `{ members: [ { membershipId, userId, name, title, status, version } ] }` (own org only); others 403 |
| `GET /api/tower/cases` | grant `tower.view` | `{ cases: [ { caseId, status, responsible, deadline, gaps, version, stalled } ] }` read from view `case_metadata` only; others 404 |
| `GET /api/tower/audit` | grant `tower.view` | `{ deniedCount, events: [ { id, at, actor, actorOrg, action, caseId, result } ] }` read from view `audit_metadata` only; others 404 |
| `POST /api/actions` | per transition table | body `{ action, caseId?, expectedVersion?, payload?, idempotencyKey? }` → 200 `{ ok: true, action, caseId, caseVersion, targetVersion, result }` (for `case.open`: `caseId` = new id, `caseVersion` = 1; for actions without a case `caseId` and `caseVersion` are `null` and `targetVersion` is the new membership or clock version) |
| `POST /api/demo/reset` | grant `demo.control` | 200 `{ ok: true }`; others 403 |

`responsible` is a display string such as `"Ana (A)"`, or `"—"`.

## 4 HTML pages

Every working page shows the header `SYNTHETIC DEMO · [person] · [organization (letter)]` and `Clock D[n] HH:MM`.
Every case page shows the ribbon `PMGT-2027-NNN · status · responsible · next action · deadline · v[n] · gaps [n]`.

| Method and path | Who | What |
|---|---|---|
| `GET /` | anyone | Public page: SYNTHETIC DEMO marker, image, one sentence, How it works · Eligibility · Service boundaries · Contact, caption |
| `GET /request-access` | anyone | Says nothing is sent or stored |
| `GET /sign-in` | anyone | Persona list; `?ended=1` shows "Your access has ended." |
| `POST /sign-in` | anyone | form `persona` → 303 to `/desk`; a revoked person → 303 to `/sign-in?ended=1`, no cookie |
| `POST /sign-out` | anyone | clears the cookie → 303 to `/` |
| `GET /desk` | signed in | Trade desk (table of visible cases or "No cases"; "Open a new case" only with `can.openCase`); Priya → 303 `/tower`; Rui, Rhea → "Nothing here yet: the review queue comes later." |
| `POST /desk/cases` | `can.openCase` | form `idempotencyKey` → `case.open` → 303 `/cases/:id` |
| `GET /cases/:id` | assigned | Ribbon, cancel form only with `can.cancel`; others: 404 page with no data |
| `POST /cases/:id/cancel` | assigned buyer | form `expectedVersion`, `reason` → `case.cancel` → 303 `/cases/:id` |
| `GET /org` | `members.revoke` | Members of the own org with a Revoke form (reason) each |
| `POST /org/members/:membershipId/revoke` | `members.revoke` | form `expectedVersion`, `reason` → `membership.revoke` → 303 `/org` |
| `GET /tower` | `tower.view` | Control tower: cases from `case_metadata`, demo panel (clock, advance, reset), denied count, JARVIS "not built yet (m5)" |
| `GET /tower/audit` | `tower.view` | Audit metadata list |
| `POST /tower/clock` | `demo.control` | form `hours`, `expectedVersion` → `clock.advance` → 303 `/tower` |
| `POST /tower/reset` | `demo.control` | reset → 303 `/tower` |

A signed-in person whose membership was revoked: any HTML page request except `/`, `/request-access` and
`/sign-in` → 303 to `/sign-in?ended=1` and the cookie is cleared; any `/cases/*` or `/api/*` request → 404 with no data.

## 5 Tests

- `npm test`: Vitest, PGlite in memory, one fresh database per `createTestApp()`.
- `npm run test:pg`: the same suite on PostgreSQL. Needs `DATABASE_URL` (e.g.
  `postgres://postgres:PASSWORD@localhost:5432/pmgt_test`, a database you can wipe); files run one at a time and each
  `createTestApp()` drops and rebuilds the `public` schema.
- `npm run test:a11y`: Playwright (T21) against a test server on port 3100; needs `npx playwright install chromium` once.
- One file: `npx vitest run tests/acceptance/t5-isolation.test.ts`.

Test harness, `import { createTestApp } from '../../src/testing.js'` (from `tests/acceptance/`):

```ts
const t = await createTestApp();          // migrated + seeded, clock D0 09:00, no cases
const ana = await t.as('ana');            // signs in through POST /sign-in; throws if refused
const r = await ana.post('/api/actions', { action: 'case.open' });   // JSON body
r.status; r.json(); r.body; r.headers;
await ana.get('/api/cases/PMGT-2027-001');
await ana.postForm('/cases/PMGT-2027-001/cancel', { expectedVersion: '1', reason: 'x' }); // HTML form post
t.anonymous();                            // client with no cookie
t.personas.ben;                           // { userId, orgId, membershipId }
await t.sqlAs('dev', 'select * from cases');   // runs as role pmgt_app with Dev's app.user_id / app.org_id (RLS)
await t.sqlOperator('select * from case_metadata');  // runs as role pmgt_operator
await t.sqlAdmin('select count(*)::int as n from audit_events'); // owner, no RLS: for checks only
t.faults.failOnce('after_change_before_outbox');     // next engine action throws there (500), test-only
await t.close();
```

Each `sql*` helper returns `rows` (array of objects). A client keeps its cookie; after a 303 to `/sign-in?ended=1` the
client's cookie is cleared like a browser's.

Fault injection: `faults.failOnce(point)` works only when `PMGT_FAULTS=1` (set by both Vitest configs). In `npm run demo`
it is off and the call is ignored. Points: `after_change_before_outbox` (after the business row and the audit event, before
the outbox event), `after_change_before_audit`.

## 6 m2: requests and quotes

Section 6 adds to sections 1 to 5; where it differs, section 6 wins. m1 texts changed by m2: the Draft next action is
`Publish request`; `case.open` gives the buyer the assignment permissions `case.view, case.cancel, rfq.manage`;
`/api/me` `can{}` has two more flags (`orgStatus`, `loadSample`); `/api/cases/:id` `can{}` for the buyer is
`{ cancel, saveRfq, publishRfq, invite, revokeInvitation, cancelRfq }`.

### 6.1 Values

- **Decimals are JSON strings**, never numbers: `"1000.000"`, `"999.0"`, `"49.70"`. Digits with an optional point; no
  sign, exponent or thousands separator. A JSON number for an amount, mass or fineness → 422.
  Gross mass: up to 3 decimals, > 0. Fineness: up to 1 decimal, > 0 and ≤ 1000. Unit price: up to 4 decimals, > 0.
  Freight: up to 2 decimals, ≥ 0 (`"0"` is a stated zero, not a gap).
- Answers give `grossG` `"1000.000"`, `fineness` `"999.0"`, `fineG` `"999.000"`, `goodsTotal` `"50049.90"` (2 decimals),
  `freight` `"150.00"` or `null`, `unitPrice` with at least 2 decimals and no trailing zeros after them (`"50.10"`).
  Pages group thousands (`50,049.90`); the API does not.
- **Times are demo labels**: `"D2 17:00"` (day, 24 h time) or `"D5"` (= D5 00:00). Answers give the label
  (`quoteDeadline: "D2 17:00"`, `deliveryFrom: "D5"`) and, for deadlines and validity, the ISO time too
  (`quoteDeadlineAt`, `decideByAt`, `validUntilAt`). D0 00:00 is `2027-01-04T00:00:00Z`; the seed clock is D0 09:00.
- Currency: only `"SYN"`. Price basis of a request: only `"per fine gram"`. A quote may send `"per gross gram"` or
  another currency only to be refused (422 "Price basis differs from request").
- Insurance: `"in freight"`, `"included in price"`, `"excluded"`, or blank. Tax status: `"excluded"`, `"included"`, or
  blank. Blank = `null`, `""` or the field left out = **not stated** = one gap row. Never zero.
- Server arithmetic (database `numeric`, rounded half up): `fineG = round(grossG × fineness / 1000, 3)`;
  `goodsTotal = round(unitPrice × fineG, 2)`.

### 6.2 Transition table (m2 rows; all through `POST /api/actions`)

Supplier organizations: B Quillstone Refining, C Velmora Metals, D Tessaro Trading (ids in section 1). "Buyer" = the
person with an active buyer assignment holding `rfq.manage` (Ana). "Supplier" = a person with an active supplier
assignment holding `quote.submit` on that case **and** whose organization has a non-revoked invitation (Ben for B,
Cara for C once invited). Bo, Bea, Dev (not invited), Priya, Rui, Rhea: case-targeted m2 actions → 404.

| Action | Target (locked) | Who may | From | Effect | Payload | `expectedVersion` | Outbox type |
|---|---|---|---|---|---|---|---|
| `rfq.save` | case | buyer | case `Draft` | creates or replaces the draft request and the ticked invitees; case stays `Draft`, version + 1 | request fields (below); `invitees` may be empty | `cases.version` | `rfq.draft_saved` |
| `rfq.publish` | case | buyer | case `Draft` | saves the request from the payload, sets it `open`, creates one invitation per invitee and one supplier assignment (`case.view, quote.submit`) per active member of that org holding `quote.submit`; case → `Request issued`, deadline = quote deadline, version + 1 | request fields; `invitees` ≥ 1; quote deadline must be after the clock | `cases.version` | `rfq.published` |
| `invitation.add` | case | buyer | case `Request issued` or `Quotes under review` | one more invitation + assignments; case version + 1 | `{ supplierOrgId }` | `cases.version` | `invitation.created` |
| `invitation.revoke` | case | buyer | same | invitation → `revoked`; that org's supplier assignments on the case → `revoked`; its quote no longer counts (status, gaps); case recomputed, version + 1 | `{ invitationId, reason: 1–500 }` | `cases.version` | `invitation.revoked` |
| `rfq.cancel` | case | buyer | same | request → `cancelled`, invitations → `closed`, case → `Cancelled` (final) | `{ reason?: ≤ 500 }` | `cases.version` | `rfq.cancelled` |
| `quote.submit` | the supplier's own invitation (case locked first) | supplier | request `open`, no quote yet, before the quote deadline | quote `under_review` + revision 1 + one gap row per blank; invitation → `quoted`, invitation version + 1; case → `Quotes under review`, case version + 1 | quote fields (below) | **the invitation's version** (`GET /api/cases/:id` → `case.version` for a supplier) | `quote.submitted` |
| `quote.revise` | same | supplier | own quote `under_review`, not expired, before the quote deadline | revision n + 1 (the previous one stays, "superseded"); open gaps of the previous revision → `closed_by_revision`; new gap rows for the new blanks; versions + 1 | quote fields | invitation version | `quote.revised` |
| `quote.withdraw` | same | supplier | own quote `under_review` and still valid | quote → `withdrawn` (final); case recomputed (`Request issued` if no live quote is left) | `{ reason?: ≤ 500 }` | invitation version | `quote.withdrawn` |
| `org.suspend` | organization (`payload.orgId`, trading orgs only) | platform grant `org.status` (Priya) | org `approved` | org → `suspended` | `{ orgId, reason: 1–500 }` | none | `org.suspended` |
| `org.reinstate` | same | same | org `suspended` | org → `approved` | `{ orgId, reason: 1–500 }` | none | `org.reinstated` |
| `demo.sample` | whole demo (**not** one engine action; `POST /api/demo/sample`) | platform grant `demo.control` (Priya) | no case yet and clock before D0 14:00, else 409 "Reset the demo first" | plays, each as a normal engine action of that person with its own audit and outbox event (audit `reason_code = 'demo.sample'`): Ana `case.open`, Ana `rfq.publish` (the lot of 6.5, B and C), clock → D0 14:00, Ben `quote.submit` r1, clock → D1 10:00, Ben `quote.revise` r2, clock → D1 11:30, Cara `quote.submit` r1 with three blanks; then one `demo.sample` audit event by Priya | `{}` | none | none of its own |

Request fields: `{ metal: string 1–80, grossG, fineness, currency: "SYN", priceBasis?: "per fine gram", region: string 1–80,
deliveryFrom, deliveryTo, quoteDeadline, decideBy, invitees: [orgId, …] }`. Rules (422): delivery from ≤ to; quote
deadline < decide by; each invitee an approved trading org other than the buyer's (a suspended one → 409
"Supplier organization not active"; a platform org, the buyer's own org or an unknown id → 422).
`invitation.add` on an org that already has an invitation (also a revoked one) → 409. After the quote deadline → 409
"Quote deadline passed".

Quote fields: `{ currency: "SYN", priceBasis: "per fine gram", unitPrice, freight?, insurance?, taxStatus?, validUntil }`.
`validUntil` must be after the clock (422). A unit price whose goods total rounds to 0.00 → 422.
`can{}` reflects the window gate: `invite`, `submit` and `revise` are false at and after the quote deadline.
Denied statuses: a supplier calling a buyer action on a case it is invited to → 403; the buyer calling `quote.*` → 404
(she has no invitation); `org.*` without the grant → 403. As everywhere, the version check comes before the permission
check: a supplier sending a stale `expectedVersion` on a buyer action gets 409, with the current version 403.

Results (`result` of the action answer): `rfq.save` / `rfq.publish` → `{ caseId, status, rfqId, number: "RFQ-0001",
rfqStatus: "draft" | "open", fineG, invitations?: [{ id, supplierOrgId }] }`; `invitation.add` → `{ caseId, status,
invitationId }`; `invitation.revoke` → `{ …, invitationStatus: "revoked" }`; `quote.submit` / `quote.revise` →
`{ caseId, quoteId, revisionId, revisionNo, goodsTotal, currency, gaps: ["freight", "insurance", "tax"], quoteStatus }`;
`quote.withdraw` → `{ caseId, quoteId, quoteStatus: "withdrawn" }`; `org.*` → `{ orgId, status }`.
For supplier actions `targetVersion` is the new invitation version; `caseVersion` is the new case version.

Case status (buyer's view, control tower):

| Status | Responsible | Next action | Deadline | Gaps |
|---|---|---|---|---|
| `Draft` | Ana (A) | `Publish request` | — | 0 |
| `Request issued` (request open, no live quote) | `Invited suppliers` | `Submit your quote` | quote deadline until it passes, then decide-by | 0 |
| `Quotes under review` (≥ 1 live quote) | Ana (A) | `Compare and decide (comes in m3)` | same | open gaps on the current revision of every live quote whose invitation is not revoked |
| `Expired` / `Cancelled` | — | `none` | — | 0 |

A live quote = status `under_review`, invitation not revoked. A free revision keeps `Quotes under review`.

A supplier never sees that row. Its own view (`GET /api/cases`, `GET /api/cases/:id` → `{ case, role: "supplier", can }`):

| Supplier status | Responsible | Next action | `version` | `gaps` |
|---|---|---|---|---|
| `Invited to quote` | `Ben (you)` | `Submit your quote` | own invitation's version | 0 |
| `Quote under review` | `Ana (buyer)` | `Waiting for the buyer` | same | open gaps of its own current revision |
| `Quote expired`, `Quote withdrawn`, `Quote deadline passed`, `Request expired`, `Request cancelled` | — | `none` | same | 0 |

Supplier `can{}`: `{ submit, revise, withdraw }`.

### 6.3 Gates (exact messages; 409 `invalid_state` unless said)

| Gate | Message | When |
|---|---|---|
| G-Eligibility | `Supplier organization not active` | any quote action by a member of a suspended org (members stay signed in and can read; they hold no permission); inviting a suspended org. Other actions by a suspended org's member: `Organization not active` |
| G-Eligibility | (404) | a supplier whose invitation is revoked: every read and action on that case is 404. The buyer sees the label `Invitation revoked` on that supplier's block (`GET /api/cases/:id/quotes` → `label`) |
| G-Window | `Quote deadline passed` | `quote.submit` / `quote.revise` / `invitation.add` at or after the quote deadline |
| G-Window | `Decide-by passed` | answer to a correction after decide-by. Built, but not reachable in m2 (corrections are m3) |
| G-Validity | `Quote expired` | any action on a quote whose current revision's valid-until has passed (final). The buyer's label and the supplier's page say `Validity ended at D2 12:00` (the real time) |
| G-Currency | 422 `Price basis differs from request` | quote currency or price basis ≠ the request's |
| G-Completeness | not a block | each blank of freight, insurance, tax = one gap row; the action answer lists `gaps`; pages say `3 gaps: freight, insurance, tax` and `GAP · not stated` |
| – | `Withdrawn by the supplier` | action on a withdrawn quote |
| – | `The request is not open` | quote action after the request expired or was cancelled |

Check order for a supplier action: 404 (not assigned / no live invitation) → idempotency → stale version 409 →
organization not active 409 → permission 403 → request open / quote expired / withdrawn 409 → window 409 → input 422
(G-Currency first, then the fields).

### 6.4 Expiry sweep (inside `clock.advance`)

After the clock moves, in the same transaction: every live quote whose current revision's valid-until ≤ now → `expired`;
every open request with decide-by ≤ now, or with quote deadline ≤ now and no live quote left → `expired` (its
invitations → `closed`, case → `Expired`). For **each** expired quote and request: one audit event (`quote.expire` /
`rfq.expire`, result `ok`, **no actor**: `actor_user_id` and `actor_org_id` null, `reason_code = 'system.demo_clock'`)
and one outbox event (`quote.expired` / `rfq.expired`), next to the clock move's own audit and outbox event.
`clock.advance` result gains `expired: n`. Cases touched get version + 1.
Sample figures: C r1 expires at D2 12:00, B r2 at D3 17:00, then the request at D3 17:00. If B is valid until D5, the
request expires at D4 17:00 (decide-by).

### 6.5 Sample figures (synthetic; design review 3.2)

Lot: `Gold bars`, 1000.000 g gross, 999.0 ‰ → 999.000 fine g, SYN, `Region North`, delivery D5 to D9, quote deadline
D2 17:00, decide by D4 17:00. B r1: 50.10, freight 150.00, in freight, excluded, valid D3 17:00 → goods 50049.90.
B r2: 49.80, freight 120.00 → 49750.20. C r1: 49.70, three blanks, valid D2 12:00 → 49650.30.

### 6.6 JSON routes added

| Route | Buyer (Ana) | Invited supplier | Anyone else |
|---|---|---|---|
| `GET /api/cases` | her cases | cases with a non-revoked invitation, in the supplier view | `[]` |
| `GET /api/cases/:id` | `{ case, can }` | `{ case, role: "supplier", can }` | 404 |
| `GET /api/cases/:id/rfq` | `{ rfq, draftInvitees: [orgId], invitations: [{ id, supplierOrgId, supplier, status, label, version, revokeReason }] }` | `{ rfq, invitation: { id, version, status } }` (no list, no other names; 404 while the request is a draft) | 404 |
| `GET /api/cases/:id/quotes` | `{ quotes: [quote + supplier, invitationId, invitationStatus, label] }` | `{ quotes: [own quote] }` or `[]` | 404 |
| `GET /api/quotes/:id`, `/api/revisions/:id`, `/api/gaps/:id` | `{ quote }` / `{ revision }` / `{ gap }` | only its own; another supplier's id → 404 | 404 |
| `GET /api/cases/:id/audit`, `/events` | as m1 | own organization's audit events; outbox events about the case in general or about itself (never another supplier's) | 404 |
| `GET /api/tower/orgs` | 404 | 404 | Priya: `{ organizations: [{ id, letter, name, status }] }` |
| `POST /api/demo/sample` | 403 | 403 | Priya: `{ ok: true, caseId }`; 409 "Reset the demo first" |

`rfq`: `{ id, number, status, metal, grossG, fineness, fineG, currency, priceBasis, region, deliveryFrom, deliveryTo,
quoteDeadline, decideBy, quoteDeadlineAt, decideByAt, publishedAt, beforeDeadline, hoursLeft }`.
`quote`: `{ id, supplierOrgId, status: "under_review" | "withdrawn" | "expired", label, currentRevisionNo, validUntil,
valid, openGaps: [field], revisions: [revision] }`.
`revision`: `{ id, revisionNo, currency, priceBasis, unitPrice, goodsTotal, freight, goodsPlusFreight, insurance,
taxStatus, validUntil, validUntilAt, submittedAt, submittedBy, state: "current" | "superseded", gaps: [{ id, field,
status: "open" | "closed_by_revision" }] }`. `goodsPlusFreight` is `null` when any of the three is blank.
The operator's routes and database role (`case_metadata`, `audit_metadata`, `org_metadata`) carry no price, term,
reason or payload.

### 6.7 HTML form routes added (each redirects 303 to the page; a refusal shows the reason, nothing saved)

`POST /cases/:id/rfq` (`do=save|publish`, the request fields as form fields, `invitees` repeated, `expectedVersion`);
`POST /cases/:id/invitations` (`supplierOrgId`); `POST /cases/:id/invitations/:invitationId/revoke` (`reason`);
`POST /cases/:id/rfq/cancel`; `POST /cases/:id/quote` (`do=submit|revise`, quote fields, `expectedVersion` = invitation
version); `POST /cases/:id/quote/withdraw`; `POST /tower/orgs/:orgId/status` (`do=suspend|reinstate`, `reason`);
`POST /tower/sample`. Page markers for tests: `data-testid="ribbon"`, `data-testid="fine-g"`,
`data-testid="quote-block-B"` (one per invited supplier, by letter), `data-testid="quote-closed"`,
`data-testid="sample-blocked"`.

### 6.8 Tests

m2 acceptance tests are `tests/acceptance/m2-*.test.ts`; the builder's engine smoke is `tests/engine/m2-smoke.test.ts`.
Fault points for T14 are the same two as in section 5 (they sit after the change of any action, so they work for
`rfq.publish` and `quote.submit`). To move the clock to an exact time in a test: read `demo_clock` with `t.sqlAdmin`,
then `clock.advance` as Priya with `{ minutes }`. To get the invitation version: `GET /api/cases/:id` as the supplier.

## 7 m3: compare and correct

Section 7 adds to sections 1 to 6; where it differs, section 7 wins. Texts changed by m3: the next action of
`Quotes under review` is `Compare and decide` (was `Compare and decide (comes in m3)`); the buyer's `can{}` has two more
flags (`snapshot`, `requestCorrection`); the buyer actions `invitation.add`, `invitation.revoke`, `rfq.cancel` are also
allowed from `Correction requested` and `Revised quote under review`.

### 7.1 Transition table (m3 rows; through `POST /api/actions`)

| Action | Target (locked) | Who may | From (case status) | Effect | Payload | `expectedVersion` | Outbox type |
|---|---|---|---|---|---|---|---|
| `comparison.snapshot` | case | buyer (`rfq.manage`) | `Quotes under review`, `Correction requested`, `Revised quote under review` | saves an immutable snapshot `S-n` of the live revision set (the current revision of every quote that is `under_review` or `correction_requested` and whose invitation is not revoked) with its figures. If a snapshot of exactly that set exists, it is returned (`created: false`) and no row is added. Case version + 1 either way | `{}` | `cases.version` | `comparison.reviewed` |
| `correction.request` | case | buyer | same three | one `correction_requests` row for that revision; the quote → `correction_requested`; the supplier's invitation version + 1; case → `Correction requested`, version + 1. The returned revision stays as submitted | `{ revisionId, reason: 1–500 }` | `cases.version` | `correction.requested` (about that supplier only) |
| `quote.revise` (answer to a correction) | the supplier's invitation | supplier | own quote `correction_requested`, still valid, **before decide-by** (also after the quote deadline) | as in 6.2; the quote → `under_review`; the returned revision's gaps → `closed_by_revision`; case → `Revised quote under review` (or `Correction requested` if another correction is still open) | quote fields | invitation version | `quote.revised` |
| `quote.withdraw` | same | supplier | own quote `under_review` or `correction_requested`, still valid | as in 6.2 | | invitation version | `quote.withdrawn` |

Results: `comparison.snapshot` → `{ caseId, status, snapshotId, label: "S-1", revisionIds: [..], created }`;
`correction.request` → `{ caseId, status, correctionId, quoteId, revisionId, quoteStatus: "correction_requested", invitationVersion }`.

Refusals of `correction.request` (409 `invalid_state` with these exact messages; checked in this order, after 404 / stale
version / permission): revision id not on this case → 404; `Invitation revoked`; `Supplier organization not active`;
`Replaced by r3` (the revision is not the quote's current one; the number is the current revision's); `Returned for
correction` (the quote already has an open correction: so a second request on the same revision is refused);
`Withdrawn by the supplier`; `Quote expired`; `Decide-by passed`; then 422 for a missing or too long reason.
`comparison.snapshot` with no live quote → 409 "There is no quote to compare".
Two of these texts are safety nets that the API cannot reach today, because the state check comes first: with no live quote
the case is back in `Request issued`, and at decide-by the sweep has set the case to `Expired`; both answer 409
`invalid_state` "Not possible: the case is …". The texts stay for the day a state rule changes.
The outbox event `comparison.reviewed` is marked `buyer_only`: only the buyer's organization reads it (row-level security
and `GET /api/cases/:id/events`). A supplier never learns that a comparison was saved. `correction.requested` is read by
the buyer and by that one supplier.
Denied: suppliers on these two actions → 403 (they see the case but lack `rfq.manage`); everyone else → 404.

G-Window for the supplier (adds to 6.3): at or after the quote deadline a free revision is `Quote deadline passed`; an answer
to an open correction is allowed until decide-by; at or after decide-by it is `Decide-by passed` (also when the sweep has
already expired the request). An expired quote stays final (`Quote expired`), also with an open correction.

### 7.2 Case status (buyer's view, control tower)

| Status | When | Responsible | Next action | Gaps |
|---|---|---|---|---|
| `Correction requested` | ≥ 1 live quote has an open correction | the person who submitted the returned revision, e.g. `Cara (C)` (the earliest open correction if several; at the same demo time, the supplier letter decides) | `Submit revised quote` | as 6.2 (the returned revision's open gaps still count) |
| `Revised quote under review` | no open correction, and ≥ 1 live quote's current revision answers a correction | Ana (A) | `Compare and decide` | as 6.2 |
| `Quotes under review` | live quotes, none of the above | Ana (A) | `Compare and decide` | as 6.2 |

Supplier's view (adds to 6.2): `Correction requested` · `Cara (you)` · `Submit revised quote` · deadline = decide-by ·
`can.revise: true` until decide-by. After the answer: `Quote under review` · `Ana (buyer)` · `Waiting for the buyer`.

### 7.3 Reads

| Route | Buyer | Invited supplier | Anyone else |
|---|---|---|---|
| `GET /api/cases/:id/comparison` | `{ columns: [column], reviewed }` | 404 | 404 |
| `GET /api/snapshots/:id` | `{ snapshot: { id, caseId, label, revisionIds, figures, at, current } }` | 404 | 404 |
| `GET /api/cases/:id/quotes`, `/api/quotes/:id`, `/api/revisions/:id` | each revision has `correction: { id, reason, requestedAt } \| null` | only on its own revisions | 404 |

`column` (one per quote whose invitation is not revoked, in supplier-letter order): `{ supplier, letter, quoteId, revision
(the current one, as 6.6), status, openGaps: [field], knownTotal, validLeft, selectable, blocked, canReturn, history: [text] }`.
- `knownTotal`: goods total + freight as a decimal string, or `null` when freight, insurance or tax is blank (the page says
  `cannot total (3 gaps)`). There is no ranking field and no "best" anywhere.
- `selectable` (text; nothing can be selected in m3, it says what would block opening a discussion in m4): `yes`;
  `yes, with 3 gaps to acknowledge`; `no · Returned for correction`; `no · Withdrawn by the supplier`;
  `no · Validity ended at D2 12:00`; `no · Supplier organization not active`. `blocked` is true for the `no` cases.
- `history`: e.g. `["r1 superseded"]`, `["r1 returned for correction"]`; empty when there is one revision.
- `reviewed`: `null`, or `{ id, label: "S-1", at: "D1 11:30", current }`. `current` is **computed**: true when a snapshot of
  exactly the live revision set exists (that snapshot is shown); otherwise the newest snapshot with `current: false`, and
  the page says `A quote changed since you reviewed it`. A quote's status label for a returned quote is `Returned for correction`.

Pages: the buyer's case page has the section "Comparison" (`data-testid="compare-B"`, `compare-C` per column;
`data-testid="reviewed"`), the button "Mark this comparison as reviewed as …" and, per column that can be returned, a
reason field and "Request missing information from …". The supplier's page shows `data-testid="correction-reason"` with
the buyer's reason and "Your r1 is kept as submitted (returned, not selectable)." Form routes:
`POST /cases/:id/comparison/review` (`expectedVersion`), `POST /cases/:id/corrections` (`revisionId`, `reason`, `expectedVersion`).

Not in m3: opening a discussion and the 409 "A quote changed since you reviewed it" on it (m4); JARVIS explanations,
drafts and the revision-comparison task (m5). The operator's routes and role still carry no price, term or reason.

### 7.4 Tests

m3 acceptance tests are `tests/acceptance/m3-*.test.ts`; the builder's engine smoke is `tests/engine/m3-smoke.test.ts`.
A quick start for a test: `POST /api/demo/sample` as Priya gives the story of 6.2 (B r2, C r1 with three gaps, clock D1 11:30).

## 8 m4: open discussion and room

Section 8 adds to sections 1 to 7; where it differs, section 8 wins. Changed by m4: the buyer's `can{}` has one more flag
(`openDiscussion`); a comparison column has two more fields (`canOpen`, `gaps`) and the comparison one more (`discussion`);
the case statuses `Discussion open` and `Closed` are reachable; a supplier's own view has the statuses `Discussion open`,
`Closed` and `Not selected`. Opening a discussion does not accept a quote, sign, order or move funds: no route, button or
table for orders, payments, title, custody, signatures or fees exists (G-Boundary, test T11).

### 8.1 Transition table (m4 rows; through `POST /api/actions` with `caseId`)

| Action | Target (locked) | Who may | From (case status) | Effect | Payload | `expectedVersion` | Outbox type |
|---|---|---|---|---|---|---|---|
| `room.open` | case | buyer (`rfq.manage`) | `Quotes under review`, `Correction requested`, `Revised quote under review` (in `Discussion open` it answers 409 "Another quote is already selected") | one `rooms` row; two participants (the buyer who opens it; the supplier's person who submitted the revision, or another assigned person of that organization if that one has left); one agenda item per acknowledged gap (gap → `acknowledged_into_room`); the quote → `selected`; every other live quote → `not_selected`; invitations `active`/`quoted` → `closed`; the request → `closed_selected`; case → `Discussion open`, deadline none, gaps 0, version + 1 | `{ revisionId, snapshotId, acknowledgedGaps: [gapId] }` | case version, required | `room.opened` (read by the buyer and the selected supplier) plus, in the same transaction, one `gap.acknowledged` per gap (selected supplier) and one `quote.not_selected` per other live quote (that supplier only; payload `{}`: no winner, no price) |
| `room.message.post` | room (case, then room) | active participant | `Discussion open` | one `room_messages` row | `{ body }` 1–2000 characters | none | `room.message.posted` |
| `room.agenda.add` | room | active participant | `Discussion open` | one agenda item, `open` | `{ body }` 1–200 | none | `room.agenda.added` |
| `room.agenda.resolve` | room | active participant | `Discussion open` | item `open` → `resolved` (once: again → 409 "This agenda item is already resolved"; unknown id → 404) | `{ agendaItemId }` | none | `room.agenda.resolved` |
| `room.note.add` | room | active participant | `Discussion open` | one private note of the actor's organization | `{ body }` 1–2000 | none | `room.note.added` (read only inside that organization) |
| `room.participant.revoke` | room | buyer participant (`rfq.manage`) | `Discussion open` | participant `active` → `revoked` (final). Not oneself (422 "You cannot revoke yourself"); already revoked → 409; unknown → 404 | `{ userId, reason }` reason 1–500 | none | `participant.revoked` |
| `room.close` | room | active participant (either side) | `Discussion open` | room → `closed` with the reason; case → `Closed`, responsible none, next action none | `{ reason }` 1–500, required | none | `room.closed` |

Every room action raises the case version by one and has one audit event and one outbox event. `room.open` has one
`room.open` audit event and, beside it, one audit event per extra outbox event (`gap.acknowledge`, `quote.not_select`;
actor: the buyer; reason code `engine.room_open`). "Live" is as in 7.1: a quote whose invitation was revoked is not
live, keeps its status and gets no `quote.not_selected`. Room events carry
`room_id`: only active participants read them. Message, agenda and note **texts never appear** in an audit event or an
outbox payload (only a sequence number). An idempotency key (2.3) works on every action.

Results: `room.open` → `{ caseId, status: "Discussion open", roomId, quoteId, revisionId, snapshotId, agendaItems, notSelected }`;
`room.message.post` → `{ caseId, roomId, messageId, seq }`; `room.agenda.add` → `{ …, agendaItemId, seq }`;
`room.agenda.resolve` → `{ …, agendaItemId, status: "resolved" }`; `room.note.add` → `{ …, noteId }`;
`room.participant.revoke` → `{ …, userId, status: "revoked" }`; `room.close` → `{ caseId, roomId, status: "Closed" }`.

Checks of `room.open`, in this order, after the engine's own (404 case not visible, idempotency, stale version 409,
permission 403, state 409):
(So when anything on the case changed after the page was loaded, the form answers the engine's "This changed since you
loaded it. Reload and try again." first; the reason, such as "A quote changed since you reviewed it", is then on the
comparison and on the reloaded confirmation page.)
1. a room exists → 409 `Another quote is already selected`;
2. 422: `revisionId` missing; `snapshotId` missing ("snapshotId is required: mark the comparison as reviewed first");
   `acknowledgedGaps` given but not a list of ids (it may be left out for a quote without gaps);
3. revision not on this case → 404;
4. 409 with the exact text: `Invitation revoked`; `Supplier organization not active`; `Decide-by passed`;
   `Replaced by r3` (the current revision's number); `Returned for correction`; `Withdrawn by the supplier`;
   `Validity ended at D2 12:00` (the revision's own valid-until; also for a quote already `expired`);
5. snapshot not on this case → 404; its revision set differs from the live set → 409 `A quote changed since you reviewed it`;
6. 422: an acknowledged id that is not an open gap of this revision; then `Acknowledge 1 open gap to continue` /
   `Acknowledge 3 open gaps to continue` (the number still missing).
As in 7.1, `Decide-by passed` is a safety net: at decide-by the sweep has already set the case to `Expired`, and the
state check answers first.

Denied: a supplier on `room.open` → 403 (sees the case, lacks `rfq.manage`); the supplier participant on
`room.participant.revoke` → 403; anyone who is not an active participant, on any room action → 404 (also the not-selected
supplier, other members and the admin of either organization, a revoked participant, the operator); after `room.close`
every room action → 409 "Not possible: the case is Closed".

### 8.2 Case status

| Status | Buyer's view (and control tower) | Selected supplier's view | Not-selected supplier's view |
|---|---|---|---|
| `Discussion open` | responsible `Ana (A) and Cara (C)` (the active participants, buyer first), next action `Discuss; close with a reason`, deadline none, gaps 0 | `Discussion open` · `Ana (buyer) and Cara (you)` · `Discuss; close with a reason` (a person of that organization who is not an active participant: responsible `—`, next action `none`, no room link) | `Not selected` · `—` · `none` |
| `Closed` | responsible `—`, next action `none` | `Closed` · `—` · `none` | `Not selected` |

A supplier whose quote was withdrawn or expired before the room opened keeps that status; one that never quoted reads
`Request closed`.

### 8.3 Reads

`GET /api/cases/:id/room` → for an active participant `{ room, can }`; anyone else 404 (with a denied audit event).
`room`: `{ id, caseId, status: "open"|"closed", version, side: "buyer"|"supplier", buyer, supplier, rfqNumber, openedAt,
closedAt, closedBy, closeReason, snapshot, selected, participants, agenda, messages, notes }`.
`snapshot` is the label ("S-1") for the buyer and **null for the supplier** (a snapshot holds other quotes).
`selected`: `{ revisionId, revisionNo, currency, priceBasis, unitPrice, goodsTotal, freight, insurance, taxStatus, knownTotal, validUntil }`
(decimal strings; a blank is null, never zero). `participants`: `[{ userId, name: "Ana (A)", status, you, canBeRevoked }]`; `status` is `active`, `revoked` (by the buyer, in the room) or `access_ended` (their own organization ended their membership: they already get 404, are not counted in "responsible", and cannot be revoked again).
`agenda`: `[{ id, seq, body, source: "gap"|"participant", status, addedBy, resolvedBy }]`; a carried gap reads
"Freight not stated in r1 (acknowledged gap)" (also "Insurance …", "Tax status …"), in that order.
`messages`: `[{ id, seq, author: "Ana (A)", mine, body, at }]`. `notes`: the reader's **own organization's** notes only.
`can`: `{ post, addAgenda, resolveAgenda, addNote, close, revokeParticipant }`.

`GET /api/cases/:id` (buyer) `can.openDiscussion`: true in the three review states before decide-by.
`GET /api/cases/:id/comparison`: each column adds `canOpen` (current, valid, under review, supplier active) and `gaps`
(`[{ id, field, status }]`, the open ones); the comparison adds `discussion`: null, or
`{ roomId, status, supplier, snapshot }` once a room exists (the comparison is then read-only).
Quote labels: `Selected for the discussion`, `Not selected`; a column's `selectable` then reads
`selected for the discussion` or `no · Not selected`.

Row-level security: `rooms`, `room_participants`, `room_agenda_items`, `room_messages` are read only by an active
participant who can still see the case; `room_notes` also needs the reader's own organization. The operator role has no
grant on any of them; the tower shows status and the responsible names only.

### 8.4 HTML pages and form routes

- `GET /cases/:id/discussion/new?revision=<id>`: the confirmation page, buyer only (others 404). It holds the texts
  "Open discussion with Velmora Metals (C)?", "Snapshot S-1 · checked just now: current, valid, 3 gaps to acknowledge"
  (or "… no gaps") in `data-testid="od-checked"`, one required tick box per gap (`name="ack"`), and the button
  "Open discussion as Ardent Vale Bullion (A)" (`data-testid="od-submit"`). If it cannot be opened now:
  `data-testid="od-blocked"` and no button. An earlier revision of a quote, or an unknown id: 404.
- `POST /cases/:id/discussion` (`expectedVersion`, `revisionId`, `snapshotId`, `ack`, `idempotencyKey`) → 303 to the room (with `?info=`);
  a refusal → 303 back with the reason, nothing saved.
- `GET /cases/:id/room`: the room, for an active participant (others 404). Markers: `data-testid="room-stamp"`,
  `"room-boundary"`, `"thread"`, `"agenda"`, `"notes"`, `"room-closed"`.
- `POST /cases/:id/room/messages` (`body`), `/room/agenda` (`body`), `/room/agenda/:itemId/resolve`, `/room/notes` (`body`),
  `/room/participants/:userId/revoke` (`reason`), `/room/close` (`reason`): each 303 back to the room.
- Buyer's case page: per comparison column `data-testid="open-C"` (the link) or `"open-C-blocked"` (review first); after
  the room exists the `reviewed` line reads "Discussion open with Velmora Metals (C), opened on snapshot S-1. This
  comparison is read-only." Supplier's case page: `data-testid="room-link"`, or `"room-hidden"` for a non-participant;
  the not-selected supplier: "Closed by the buyer · Not selected. You are not told who was selected, or at what price."

### 8.5 Tests

T4, T11, T12, T19, T3 (room part), the `room.open` parts of T2, T18 and T24, T1 rows, T13 and T14 rows for the seven
actions, T21. Harness as in section 5; fault points as before. T4 (a), the race, needs PostgreSQL: on PGlite the two
requests run one after the other.

## 9 m5: JARVIS (simulated)

Section 9 adds to sections 1 to 8; where it differs, section 9 wins. JARVIS is **simulated**: rule-based sentences, no AI
model. It is a **separate program** (`src/jarvis/worker.ts`) that knows one address and one token. It has no database
login, no session, and reaches only the three routes of 9.4. It explains and drafts; it never ranks or recommends a
supplier, never sends anything, never changes a case, and never calculates (every figure it uses is computed by the
server and handed to it as a decimal string). Changed by m5: the buyer's `can{}` has two more flags (`askJarvis`,
`decideDraft`); `GlobalCan` has `pauseJarvis`; a correction request (by hand or through a draft) also writes one
notification preview for the person who submitted the returned revision.

### 9.1 Transition table (m5 rows; through `POST /api/actions`)

| Action | Target (locked) | Who may | From | Effect | Payload | `expectedVersion` | Outbox type |
|---|---|---|---|---|---|---|---|
| `jarvis.explain.request` | case | buyer (`rfq.manage`) | `Quotes under review`, `Correction requested`, `Revised quote under review` | one `jarvis_requests` row for that snapshot; case version + 1 | `{ snapshotId }` | case version, required | `jarvis.explain.requested` (buyer only) |
| `jarvis.draft.approve` | case | the draft's named reviewer, with `rfq.manage` | same three | the draft → `approved` with the final text, and **in the same transaction** everything `correction.request` does (7.1) with that text as the reason; or the draft → `blocked` and nothing else | `{ draftId, body? }` body 1–500 (left out: the draft's own text) | case version, required | `jarvis.draft.approved` (buyer only) plus `correction.requested`; or `jarvis.draft.blocked` (buyer only) |
| `jarvis.draft.reject` | case | the draft's named reviewer, with `rfq.manage` | same three | the draft → `rejected` | `{ draftId }` | case version, required | `jarvis.draft.rejected` (buyer only) |
| `jarvis.pause` | JARVIS state | operator grant `jarvis.pause` | running | paused: the worker gets no events and its posts answer 409 | `{}` | none | `jarvis.paused` |
| `jarvis.resume` | JARVIS state | operator grant `jarvis.pause` | paused | running: the worker reads on from where it stopped | `{}` | none | `jarvis.resumed` |

Checks, after the engine's own (404, idempotency, stale version 409, permission 403, state 409):
- `jarvis.explain.request`: 422 `snapshotId` missing or not an id ("snapshotId is required: mark the comparison as
  reviewed first"); snapshot not on this case → 404; its set is not the live set → 409 `A quote changed since you
  reviewed it`; asked before → 409 `JARVIS was already asked about S-1` (the snapshot's label).
- `jarvis.draft.approve` / `.reject`: 422 `draftId` missing; a draft that is not on this case **or whose reviewer is not
  the actor** → 404; not pending → 409 `This draft is already approved` (or `rejected`, `blocked`); approve only: body not
  1–500 characters → 422; then, if the person the draft is addressed to lost access (invitation revoked, membership or
  case assignment ended, organization not active): the draft becomes `blocked`, the answer is 200 with
  `draftStatus: "blocked"` and no correction is requested; else the checks and texts of `correction.request` (7.1), such
  as `Replaced by r2`, `Returned for correction`, `Withdrawn by the supplier`, `Quote expired`, `Decide-by passed`
  (409, the draft stays pending and is shown as superseded).
- `jarvis.pause` when paused → 409 `JARVIS is already paused`; `jarvis.resume` when running → 409 `JARVIS is not paused`.
  Anyone without the grant → 403.

Results: `jarvis.explain.request` → `{ caseId, status, snapshotId, label }`; `jarvis.draft.approve` → the result of
`correction.request` plus `{ draftId, draftStatus: "approved" }`, or `{ caseId, status, draftId, draftStatus: "blocked" }`;
`jarvis.draft.reject` → `{ caseId, status, draftId, draftStatus: "rejected" }`; pause / resume → `{ paused }`.
Each case action raises the case version by one, with one audit event and one outbox event; an approval that requests
the correction has one more of each (`correction.request` / `correction.requested`, actor: the reviewer, reason code
`engine.jarvis_draft`). Draft and task texts never appear in an audit event or an outbox payload.

### 9.2 Tasks and drafts

A **task** is what JARVIS wrote for one person: `kind` (`comparison_explanation`, `revision_comparison`,
`completeness_check`, `deadline_watch`), `agent` (`04`, `04`, `02`, `orchestrator`), 1 to 12 `lines`, each
`{ text, cites: ["B r2", "C r1", "B r1→r2", "RFQ-0001"] }` with at least one citation. One task per source and kind
(`UNIQUE (source_key, kind)`): a replayed event creates nothing new. Tasks are never changed or deleted.

| Event the worker reads | Task | Written for | Source |
|---|---|---|---|
| `jarvis.explain.requested` | `comparison_explanation`, with one **draft** per quote of that snapshot that has gaps and is under review | the buyer who asked | the snapshot; citations are exactly its revisions (and "B r1→r2" for a revised one) |
| `quote.submitted`, `quote.revised` | `completeness_check` | the person who submitted that revision (own quote only) | that revision |
| `quote.revised` | `revision_comparison` | the buyer who opened the case | that revision and the one before |
| `rfq.published` | `deadline_watch` | the buyer who opened the case | the request |
| any other event | nothing (it is acknowledged) | | |

Status of a task (computed, never stored): `current`; `out of date` (explanation: the snapshot's set is no longer the
live set; revision tasks: that revision is no longer the current one of a live quote); `closed` (the request is no
longer open). A **draft** has a named `reviewer` (the buyer who asked) and is addressed to the person who submitted the
revision; stored status `pending`, `approved`, `rejected`, `blocked`; shown as `superseded` while pending if its
revision is no longer current and under review or the request is closed. A decided draft is final. (After a
correction requested by hand the explanation stays `current`, because the returned quote is still in the live set,
while its draft shows `superseded`.) `can.askJarvis` and `can.decideDraft` say only that the person may use these
actions in the case's state; the ask form is shown only with a current review that was not asked yet. The person a draft
is addressed to never reads the draft: they see the correction request and a notification preview.

Sample story (6.5), after Ana's review S-1 and "Ask JARVIS": the explanation's lines are
1. `Same basis (per fine gram) and currency (SYN).` [B r2, C r1]
2. `C's goods total is 99.90 SYN lower.` [B r2, C r1]
3. `C left freight, insurance and tax status blank: 3 gaps.` [C r1]
4. `B's known total 49,870.20 SYN is goods plus freight. C's total is lower only if its freight is under 219.90 SYN, with insurance and tax status on the same terms.` [B r2, C r1]
5. `B revised: unit price 50.10 → 49.80; freight 150.00 → 120.00.` [B r1→r2]
6. `C r1 validity ends D2 12:00, before the quote deadline (D2 17:00).` [C r1]

and one draft to Cara (C), source C r1: `Please state freight, insurance and tax status for RFQ-0001. Your revision 1 is
kept unchanged.` After C r2 (freight 140.00, in freight, excluded) and a new review S-2 and ask: `Both totals known.
C r2 49,790.30 SYN is 79.90 lower than B r2 49,870.20 SYN. Both exclude tax.`, no draft, and S-1's explanation is
`out of date`. Ana's revision comparison for C: `C r1 → r2: freight added: 140.00; insurance added: in freight; tax
status added: excluded; valid until D2 12:00 → D3 17:00. Unit price unchanged.` [C r1→r2]. Cara's completeness check for
r1: `Your r1 leaves freight, insurance and tax status blank: 3 gaps. The buyer sees each blank as a gap, never as zero.`
No line of any task holds a word of ranking or advice ("best", "cheapest", "recommend", "winner", "should choose");
the server refuses such a line (9.4).

### 9.3 Reads (signed-in people; `/api`)

- `GET /api/cases/:id/jarvis` → `{ jarvis: { side: "buyer" | "supplier", jarvis: "online" | "offline" | "paused",
  ask, tasks } }`. `ask` (buyer only; null when the comparison is not reviewed or changed since):
  `{ snapshotId, label: "S-1", asked: "D1 11:30" | null, answered }`. `tasks`, newest first:
  `[{ id, kind, agent, title, status, lines, at, drafts: [{ id, to: "Cara (C)", cite: "C r1", body, status, finalBody, decidedAt }] }]`.
  Only the reader's **own** tasks (row-level security: written for that person, who still sees the case) and, for
  drafts, only where the reader is the named reviewer. A supplier therefore gets only completeness checks of their own
  revisions; never an explanation, a revision comparison or a draft. Case not visible → 404.
- `GET /api/jarvis/tasks/:id` → `{ task }` for the person it was written for; anyone else, or an unknown id → 404.
- `GET /api/jarvis/queue` → `{ jarvis, total, parts, previews: [{ id, caseId, body, at }] }`: the reader's current
  tasks (not `deadline_watch`) plus pending drafts, e.g. `2` and `"1 explanation, 1 correction draft"`, and the reader's
  own notification previews. A preview for a correction reads `Correction requested on your quote for RFQ-0001. The
  buyer's reason: "…"`; it names no other supplier and no price. Previews are local: nothing is sent.
- `GET /api/tower/jarvis` (operator, `tower.view`; others 404) → `{ jarvis: { state, eventsBehind, draftsPending,
  refused, tasks } }`: counts only, from the view `jarvis_health`. The operator role has no grant on any JARVIS table and
  reads no JARVIS text, draft, name or price anywhere.
- "online" = the worker was seen in the last 10 real seconds.

### 9.4 The worker's routes (`/jarvis-api`, header `authorization: Bearer <token>`)

Only the SHA-256 hash of the token is stored (`service_tokens`). No or a wrong token → 401 on all three. The token gives
nothing else: on `/api/*` it is 404 like any request without a session, on pages it is "not signed in". A session
cookie gives nothing on `/jarvis-api` (401).

- `GET /jarvis-api/events` → `{ paused, events: [{ seq, type, context: { kind, cites, facts } }] }`: up to 20 events not
  yet acknowledged, oldest first; `paused: true` and no events while paused. `context.kind` is `explain`, `quote`,
  `deadline` or `none`. A context holds only what the task's reader may read on that case: figures of the cited
  revisions, gaps, deadlines, the request number, supplier letters. It never holds room messages, agenda items, private
  notes, correction reasons, names of people, another case, or (for a `quote` context) anything of another supplier.
- `POST /jarvis-api/tasks` `{ eventSeq, kind, lines, drafts? }` → `{ taskId, created, drafts }`. A draft is
  `{ cite: "C r1", body }` (body 1–500 characters; only with a `comparison_explanation`). The **server** decides
  who the task is for and what it is about, from the event. 422 when: the kind does not belong to that event; lines are
  not 1 to 12 items of 1–400 characters; a line has no citation or one outside `context.cites`; a line or draft holds a
  ranking or advice word; a draft is not about a quote with gaps, current and under review, in that snapshot. Each 422
  adds one to the "refused posts" count (a 404 or 409 does not). Unknown event → 404; paused → 409. The same task again → 200 with
  `created: false` and nothing new. A created task has one audit event `jarvis.task.proposed` (actor: the system; kind
  and counts only).
- `POST /jarvis-api/events/:seq/ack` → `{ acked: true }`; paused → 409; unknown → 404. A crash after a task was saved
  and before the acknowledgement is safe: the event comes again, the task is kept once (test T15).

### 9.5 HTML pages and form routes

- Buyer's case page (published request): a panel with `data-testid="jv-banner"` "SYNTHETIC DEMO · SIMULATED JARVIS ·
  rule-based · not advice", the state (`jv-state`), then: `jv-ask-blocked` ("To ask JARVIS for an explanation, mark the
  comparison as reviewed first…"), or the button `jv-ask` "Ask JARVIS to explain S-1 as Ardent Vale Bullion (A)", or
  `jv-waiting` ("Asked about S-1 at D1 11:30. …"). Each task is `data-testid="jv-task"` with `data-kind`; each draft
  `jv-draft` with `data-status`. A pending draft has a text field, "Approve and request correction as Ardent Vale
  Bullion (A)" and "Reject this draft".
- Supplier's case page: the panel "JARVIS · your completeness check" with the supplier's own tasks only.
- Desk: `data-testid="jv-queue"`, in the sample story after Ana's ask: "3 for you (1 explanation, 1 revision comparison,
  1 correction draft) · JARVIS: online", and `previews`. Pages word the states "online", "offline (the worker program is
  not running)" and "paused by the operator".
- Control tower: `data-testid="jv-health"` "JARVIS: online · events behind 0 · drafts pending 1 · refused posts 0 ·
  tasks written 6", and "Pause JARVIS" / "Resume JARVIS".
- Form routes (303 back to the page with the result or the refusal): `POST /cases/:id/jarvis/explain`
  (`expectedVersion`, `snapshotId`), `POST /cases/:id/jarvis/drafts/:draftId/approve` (`expectedVersion`, `body`),
  `POST /cases/:id/jarvis/drafts/:draftId/reject` (`expectedVersion`), `POST /tower/jarvis` (`do=pause|resume`).

### 9.6 Tests

Harness (section 5) additions: `t.jarvis.tick()` runs one pass of the worker through the same routes and token as the
separate program (the tests start no second process); `t.jarvis.tick({ crashBeforeAck: true })` throws after the first
proposal, before its acknowledgement; `t.jarvis.call(method, path, body?, token?)` calls a service route with any token
(`null` = none); `t.jarvis.token`. Tests: T8, T9 (the JARVIS part), T15, T16, T17, T20, T1 (JARVIS rows), T3 (pending
draft → blocked), T13 and T14 rows for the five actions, T21 for the panel.
