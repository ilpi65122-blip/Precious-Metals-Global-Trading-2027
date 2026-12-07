# Data model (m1 Spine + m2 Requests and quotes + m3 Compare and correct)

SYNTHETIC DEMO. All people, organizations and cases are synthetic. Source of the design:
`milestones/m0-demo-design/DESIGN-REVIEW.md` 4.3 (database rules). m1 and m2 are built (m2: section "m2 tables" below).
Comparison snapshots (m3), rooms (m4) and JARVIS tables (m5) are below.

Migrations: `app/migrations/NNN_name.up.sql` and `NNN_name.down.sql`, applied in order by
`npm run migrate` (and by `npm run demo`), recorded in `schema_migrations`.

## Tables

| Table | Key columns | Rules |
|---|---|---|
| `organizations` | `id uuid PK`, `letter char(1) UNIQUE`, `name`, `kind` (`trading` \| `platform`), `status` (`approved` \| `suspended`) | All four trading orgs are `approved` in the seed |
| `users` | `id uuid PK`, `persona_key UNIQUE` (`ana`, `ben` …), `display_name`, `short_name`, `sort_order` | No passwords, no emails |
| `memberships` | `id uuid PK`, `user_id`, `org_id`, `title`, `permissions text[]`, `status` (`active` \| `revoked`), `revoked_at`, `revoked_by`, `revoke_reason`, `version int` | `UNIQUE (user_id, org_id)`; `CHECK` permission strings are known; reason `NOT NULL` when revoked |
| `platform_grants` | `(user_id, permission) PK`, `granted_at` | `tower.view`, `demo.control`, `jarvis.pause`, `review.queue`; valid only with an active membership in a `platform` org |
| `cases` | `id text PK` (`PMGT-2027-NNN`), `buyer_org_id`, `status`, `responsible_user_id`, `next_action`, `deadline` (null in m1), `open_gaps int` (0 in m1), `version int`, `created_at`, `next_action_changed_at` | `CHECK id ~ '^PMGT-2027-[0-9]{3}$'`; `CHECK status IN (...)` (all statuses of design review 4.2); `CHECK version >= 1` |
| `case_counters` | `(year) PK`, `last_no int` | Locked `FOR UPDATE` by `case.open`, so a rolled-back open leaves no gap in the numbers |
| `case_assignments` | `id uuid PK`, `case_id FK`, `user_id`, `org_id`, `role` (`buyer` in m1; `supplier` from m2), `permissions text[]`, `status` (`active` \| `revoked`), `expires_at` | `UNIQUE (case_id, user_id)`; `FK (user_id, org_id) → memberships (user_id, org_id)` |
| `audit_events` | `id bigserial PK`, `at` (demo clock), `actor_user_id`, `actor_org_id`, `action`, `case_id` (null for actions without a case), `case_version`, `target_type`, `target_id`, `result` (`ok` \| `denied`), `status_code`, `reason_code`, `reason_text`, `before jsonb`, `after jsonb` | Trigger refuses `UPDATE` and `DELETE` (immutable) |
| `outbox_events` | `seq bigserial PK`, `type`, `case_id`, `case_version`, `target_id`, `payload jsonb`, `created_at` | Written only by the engine, in the same transaction as the change and the audit event; payload never holds terms |
| `idempotency_keys` | `(actor_user_id, action, key) PK`, `payload_hash`, `status_code`, `result jsonb`, `created_at` | Same key + same payload → stored result; different payload → 409 |
| `demo_clock` | `id = 1 PK`, `epoch` (D0 00:00), `current_at`, `version int` | `now_demo()` returns `current_at`; seed starts at D0 09:00 |
| `schema_migrations` | `name PK`, `applied_at` | Migration bookkeeping only |

Decimal units: amounts and masses arrive in m2 with the column types of design review 4.3
(`numeric(14,3)` grams, `numeric(5,1)` ‰, `numeric(20,2)` totals, `numeric(20,4)` unit prices). No `real` / `double precision` column exists (checked by a test).

Time: every timestamp the engine writes comes from `now_demo()`. The header shows `Clock D[n] HH:MM`,
where `n` = whole days since `demo_clock.epoch`.

## Views

| View | Columns | Who reads it |
|---|---|---|
| `case_metadata` | `case_id`, `status`, `responsible` (short name and org letter), `deadline`, `open_gaps`, `version`, `next_action_changed_at`, `stalled` (next action unchanged > 24 demo hours) | Operator role only |
| `audit_metadata` | `id`, `at`, `actor` (short name), `actor_org` (letter), `action`, `case_id`, `result` | Operator role only |

No terms, notes, reasons or before/after values are in either view.

## Database roles and row-level security (second layer)

The engine and the sign-in lookup run as the database owner (the login role). Every page and API **read**
runs inside a transaction that does `SET LOCAL ROLE pmgt_app` (or `pmgt_operator` for the control tower)
and sets `app.user_id` and `app.org_id` with `set_config(..., true)`.

| Role | Can read | Policy |
|---|---|---|
| `pmgt_app` | `cases`, `case_assignments`, `audit_events`, `outbox_events`, `memberships`, `users`, `organizations`, `platform_grants`, `demo_clock` (SELECT only; no INSERT, UPDATE, DELETE grants at all) | `cases`, `case_assignments`, `outbox_events`: only cases where the reader has an **active** assignment and an active membership in `app.org_id`. `audit_events`: rows with `actor_org_id = app.org_id` and either no case or a case the reader can see. `memberships`: own org only. `platform_grants`: own rows only. |
| `pmgt_operator` | `case_metadata`, `audit_metadata`, `demo_clock` | No grant on any other table |

Policies call `app_can_see_case(case_id)`, a `SECURITY DEFINER` function, to avoid policy recursion.
The roles are cluster-wide (PostgreSQL) and created by the first migration if missing.

## m2 tables (migration `003_rfq_quotes`)

| Table | Key columns | Rules (constraints and triggers) |
|---|---|---|
| `rfqs` | `id uuid PK`, `case_id UNIQUE` (one request per case, D-1), `buyer_org_id`, `number` (`RFQ-NNNN`), `status` (`draft`, `open`, `closed_selected`, `expired`, `cancelled`, `superseded`), `metal`, `gross_g numeric(14,3)`, `fineness numeric(5,1)`, `fine_g numeric(14,3)`, `currency`, `price_basis`, `region`, `delivery_from`, `delivery_to`, `quote_deadline`, `decide_by`, `published_at` | `CHECK gross_g > 0`; `CHECK fineness > 0 AND fineness <= 1000`; `CHECK fine_g = round(gross_g * fineness / 1000, 3)`; `CHECK quote_deadline < decide_by`; `CHECK delivery_from <= delivery_to`; `UNIQUE (id, currency)` (target of the currency FK) |
| `rfq_draft_invitees` | `(rfq_id, supplier_org_id) PK` | The buyer's ticks before publishing; emptied at publish. Buyer only |
| `invitations` | `id uuid PK`, `rfq_id`, `case_id`, `supplier_org_id`, `status` (`active`, `quoted`, `closed`, `revoked`), `version int`, `invited_at`, `invited_by`, `revoked_at`, `revoke_reason` | `UNIQUE (rfq_id, supplier_org_id)` (one invitation per supplier); insert trigger: request `open`, before the quote deadline, organization `approved` and `trading`, not the buyer's own |
| `quotes` | `id uuid PK`, `invitation_id UNIQUE` (one quote per invitation), `rfq_id`, `case_id`, `supplier_org_id`, `status` (`under_review`, `correction_requested`, `withdrawn`, `expired`, `selected`, `not_selected`), `current_revision_no`, `ended_at` | |
| `quote_revisions` | `id uuid PK`, `quote_id`, `revision_no`, `rfq_id`, `currency`, `price_basis`, `unit_price numeric(20,4)`, `goods_total numeric(20,2)`, `freight numeric(20,2) NULL`, `insurance NULL`, `tax_status NULL`, `valid_until`, `submitted_at`, `submitted_by` | `UNIQUE (quote_id, revision_no)`; `FK (rfq_id, currency) → rfqs (id, currency)`; insert trigger: organization approved, submitter an active member, request open, quote not ended, revision window (free until the quote deadline; after it only for `correction_requested`, until decide-by), price basis = the request's; triggers refuse `UPDATE` and `DELETE` (immutable) |
| `gaps` | `id uuid PK`, `revision_id`, `quote_id`, `case_id`, `supplier_org_id`, `field` (`freight`, `insurance`, `tax`), `status` (`open`, `closed_by_revision`, `acknowledged_into_room`) | `UNIQUE (revision_id, field)`: one row per blank. NULL in a revision = not stated, never zero |

Also changed by 003: `outbox_events.supplier_org_id` (who an event is about; null = about the case in general);
`case_assignments.permissions` may hold `rfq.manage` and `quote.submit`; `platform_grants.permission` may be `org.status`
(seeded for Priya).

Views added: `supplier_cases` (`case_id`, `created_at`, `buyer_name`, `buyer_letter`, `buyer_person`; only cases where
the reader's organization holds a non-revoked invitation and the reader has an active assignment), `org_metadata`
(`id`, `letter`, `name`, `kind`, `status`; operator only). `case_metadata.responsible` reads `Invited suppliers` while a
case is `Request issued`.

Row-level security added (role `pmgt_app`; helper functions `app_is_buyer(case_id)`, `app_is_invited(case_id)`):

| Table | A reader sees a row when |
|---|---|
| `cases` | the reader's organization is the buyer and the reader has an active assignment. **A supplier never reads the case row** (its status, version and gap count would reveal other suppliers); it reads `supplier_cases` |
| `case_assignments` | on a case the reader can see: own organization's rows, or all rows for the buyer |
| `rfqs` | buyer; or invited (not revoked) and the request is not a draft |
| `rfq_draft_invitees` | buyer only |
| `invitations` | buyer; or `supplier_org_id = app.org_id`, not revoked, reader assigned |
| `quotes`, `quote_revisions`, `gaps` | buyer; or `supplier_org_id = app.org_id` and still invited |
| `outbox_events` | on a case the reader can see, and `supplier_org_id` is null, the reader's own organization, or the reader is the buyer |

The operator role has no grant on any m2 table.

## m3 tables (migration `004_compare_correct`)

| Table | Key columns | Rules |
|---|---|---|
| `comparison_snapshots` | `id uuid PK`, `case_id`, `rfq_id`, `seq int` (S-1, S-2 …), `revision_ids uuid[]`, `figures jsonb` (per revision: numbers as decimal strings, blanks as null, `knownTotal` null with a blank), `hash` (SHA-256 of the sorted revision ids), `created_at`, `created_by` | `UNIQUE (case_id, hash)`, `UNIQUE (case_id, seq)`; triggers refuse `UPDATE`, `DELETE`, `TRUNCATE`. "Current" or "out of date" is computed against the live set, never stored |
| `correction_requests` | `id uuid PK`, `revision_id UNIQUE` (once per revision), `quote_id`, `case_id`, `supplier_org_id`, `reason NOT NULL` (1–500), `requested_at`, `requested_by` | insert trigger: the revision is the quote's current one, the quote is `under_review`, the request is open and before decide-by; triggers refuse `UPDATE`, `DELETE`, `TRUNCATE` |

Row-level security: `comparison_snapshots` buyer only; `correction_requests` buyer, or `supplier_org_id = app.org_id` while
invited. The operator role has no grant on either.

## m4 tables (migration `005_discussion_room`)

| Table | Key columns | Rules |
|---|---|---|
| `rooms` | `id uuid PK`, `case_id UNIQUE`, `rfq_id UNIQUE` (one room per request, D-1), `quote_id UNIQUE`, `selected_revision_id` with FK `(selected_revision_id, rfq_id)` → `quote_revisions (id, rfq_id)`, `snapshot_id` FK, `buyer_org_id`, `supplier_org_id`, `status` open/closed, `case_version`, `opened_*`, `closed_*`, `close_reason` | `CHECK (buyer_org_id <> supplier_org_id)`; insert trigger: current revision, quote under review and valid, request open, snapshot of this case holding the revision; update trigger: what was selected never changes, a closed room never changes; no delete, no truncate |
| `room_participants` | `(room_id, user_id) PK`, `org_id`, `status` active/revoked, `revoked_*`, `revoke_reason` | FK `(user_id, org_id)` → memberships; organization must be one of the room's two; revoked is final |
| `room_agenda_items` | `id`, `room_id`, `seq`, `body` 1–200, `source` participant/gap, `gap_id UNIQUE` (a carried gap), `status` open/resolved, `added_*`, `resolved_*` | only "mark resolved, once" may change a row |
| `room_messages` | `id`, `room_id`, `seq`, `author_user_id`, `author_org_id`, `body` 1–2000, `posted_at` | append-only |
| `room_notes` | `id`, `room_id`, `org_id`, `author_user_id`, `body` 1–2000, `created_at` | append-only; private to `org_id` |

All five tables also carry `case_id NOT NULL`. A trigger on the last three refuses a write unless the room is open and the writer is an active participant.
`outbox_events` gains `room_id` (only active participants read the event) and `private_org_id` (only that organization).
Row-level security: function `app_in_room(room_id)` (this person, in this organization, active participant, case still
visible); `room_notes` also `org_id = app.org_id`. The operator role has no grant on any m4 table; the views
`case_metadata` and `CASE_SELECT` name the active participants through `room_responsible(case_id)` (names only).
`supplier_cases` gains `case_closed`. Still no table for orders, payments, title, custody, signatures or fees.

## Reset

`demo.reset` (Priya's button or `npm run demo:reset`) runs, in one transaction:
`DROP SCHEMA public CASCADE`, `CREATE SCHEMA public`, all up-migrations, the seed. The audit history does not survive
a reset. This is the only change that does not go through `workflow.apply`.

## Rollback

`npm run migrate:down` runs the down files in reverse order. On the PC: delete `app/.pglite/` (PGlite) or drop the database
(PostgreSQL), and revert the commit.

## m5 tables (migration `006_jarvis`)

| Table | Key columns | Rules |
|---|---|---|
| `service_tokens` | `name PK` (`jarvis`), `token_hash` (SHA-256 hex) | The worker's token is never stored, only its hash. No grant to any reader role. |
| `jarvis_state` | `id = 1`, `paused`, `paused_by`, `changed_at`, `last_seen_at` (real time), `refused` | One row. No grant to any reader role; `jarvis_status()` tells anyone signed in `online`, `offline` or `paused`. |
| `jarvis_event_acks` | `event_seq PK → outbox_events` | The worker's cursor: an acknowledged event is not handed out again. |
| `jarvis_requests` | `snapshot_id PK → comparison_snapshots`, `case_id`, `requested_by`, `requested_org_id`, `requested_at` | "Ask JARVIS to explain": once per snapshot. Read by the buyer only. |
| `jarvis_tasks` | `id`, `case_id`, `kind`, `agent`, `source_key`, `snapshot_id`, `revision_id`, `audience_user_id`, `audience_org_id`, `lines jsonb`, `event_seq`, `created_at` | `UNIQUE (source_key, kind)`; append-only (no update, delete, truncate). Read only by the audience person while they can see the case. |
| `jarvis_drafts` | `id`, `task_id`, `case_id`, `revision_id`, `reviewer_user_id NOT NULL`, `reviewer_org_id`, `audience_user_id`, `audience_org_id`, `body`, `status`, `final_body`, `correction_id`, `decided_at`, `decided_by` | `UNIQUE (task_id, audience_user_id)`; only the decision can be written, once, by the named reviewer (trigger); approved ⇔ a correction id. Read only by the reviewer. |
| `notification_previews` | `id`, `case_id`, `user_id`, `org_id`, `kind`, `body`, `created_at` | Append-only. Read only by that person. A local preview; nothing is sent. |
| view `jarvis_health` | `paused`, `last_seen_at`, `refused`, `events_behind`, `drafts_pending`, `tasks_total` | The operator's only JARVIS read: counts. |

Amounts inside `lines` are decimal strings from numeric columns. JARVIS has no database role.
