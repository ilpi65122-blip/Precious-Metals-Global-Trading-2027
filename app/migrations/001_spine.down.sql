DROP TABLE IF EXISTS idempotency_keys, outbox_events, audit_events, case_assignments, cases, case_counters,
  platform_grants, memberships, users, organizations, demo_clock CASCADE;
DROP FUNCTION IF EXISTS audit_events_immutable();
DROP FUNCTION IF EXISTS now_demo();
-- Roles pmgt_app and pmgt_operator are cluster-wide and left in place (other databases may use them).
