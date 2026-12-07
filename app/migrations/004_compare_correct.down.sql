-- Reverses 004_compare_correct. Run only on a demo database: snapshots and correction requests are dropped.
DROP POLICY outbox_read ON outbox_events;
CREATE POLICY outbox_read ON outbox_events FOR SELECT TO pmgt_app
  USING (case_id IS NOT NULL AND app_can_see_case(case_id)
         AND (supplier_org_id IS NULL OR supplier_org_id = app_org() OR app_is_buyer(case_id)));
ALTER TABLE outbox_events DROP COLUMN buyer_only;
DROP TABLE correction_requests;
DROP FUNCTION correction_requests_rules();
DROP FUNCTION correction_requests_immutable();
DROP TABLE comparison_snapshots;
DROP FUNCTION comparison_snapshots_immutable();
