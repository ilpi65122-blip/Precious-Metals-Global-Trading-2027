# API contract (m1 Spine)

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
| `clock.advance` | demo clock | platform grant `demo.control` (Priya) | – | `current_at + hours`, clock version + 1 | `{ hours: integer 1–240 }` | `demo_clock.version` | `clock.advanced` |
| `demo.reset` | whole database (**not** through the engine) | platform grant `demo.control` (Priya) | – | database rebuilt from migrations + seed | `{}` | none | none. The old audit history is gone; the new history starts with one `demo.reset` audit event (result `ok`, actor Priya, or no actor for `npm run demo:reset`) |

`demo.reset` is permission-checked with the same `can{}` table; a refused reset writes a `denied` audit event like
any other refused action.

Case status after an action, with responsible and next action (design review 4.2, m1 part):

| Status | Responsible | Next action (text) | Deadline | Gaps |
|---|---|---|---|---|
| `Draft` | the buyer (Ana) | `Publish request (comes in m2)` (text only, no button) | `—` | 0 |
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
