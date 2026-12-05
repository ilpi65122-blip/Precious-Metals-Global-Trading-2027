# Data model (m1 Spine)

SYNTHETIC DEMO. All people, organizations and cases are synthetic. Source of the design:
`milestones/m0-demo-design/DESIGN-REVIEW.md` 4.3 (database rules). Only the m1 part is built.
Requests, invitations, quotes, revisions, gaps, rooms and JARVIS tables come in m2 to m5.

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

Decimal units: no amounts or masses are stored in m1. The column types of design review 4.3
(`numeric(14,3)` grams, `numeric(5,1)` ‰, `numeric(20,2)` totals, `numeric(20,4)` unit prices) arrive with
the tables that use them in m2. No `real` / `double precision` column exists (checked by a test).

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

## Reset

`demo.reset` (Priya's button or `npm run demo:reset`) runs, in one transaction:
`DROP SCHEMA public CASCADE`, `CREATE SCHEMA public`, all up-migrations, the seed. The audit history does not survive
a reset. This is the only change that does not go through `workflow.apply`.

## Rollback

`npm run migrate:down` runs the down files in reverse order. On the PC: delete `app/.pglite/` (PGlite) or drop the database
(PostgreSQL), and revert the commit.
