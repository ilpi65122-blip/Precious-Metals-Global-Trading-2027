-- Reverses 004_compare_correct. Run only on a demo database: snapshots and correction requests are dropped.
DROP TABLE correction_requests;
DROP FUNCTION correction_requests_rules();
DROP FUNCTION correction_requests_immutable();
DROP TABLE comparison_snapshots;
DROP FUNCTION comparison_snapshots_immutable();
