-- Rollback of m2: drops requests, invitations, quotes, revisions and gaps (their data is lost).
CREATE OR REPLACE VIEW case_metadata AS
  SELECT c.id AS case_id, c.status,
         coalesce(u.short_name || ' (' || o.letter || ')', '—') AS responsible,
         c.deadline, c.open_gaps, c.version, c.next_action_changed_at,
         (c.next_action IS NOT NULL AND now_demo() - c.next_action_changed_at > interval '24 hours') AS stalled
  FROM cases c
  LEFT JOIN users u ON u.id = c.responsible_user_id
  LEFT JOIN case_assignments a ON a.case_id = c.id AND a.user_id = c.responsible_user_id
  LEFT JOIN organizations o ON o.id = a.org_id;
DROP VIEW org_metadata;
DROP VIEW supplier_cases;
DROP POLICY cases_read ON cases;
CREATE POLICY cases_read ON cases FOR SELECT TO pmgt_app USING (app_can_see_case(id));
DROP POLICY assignments_read ON case_assignments;
CREATE POLICY assignments_read ON case_assignments FOR SELECT TO pmgt_app USING (app_can_see_case(case_id));
DROP POLICY outbox_read ON outbox_events;
CREATE POLICY outbox_read ON outbox_events FOR SELECT TO pmgt_app
  USING (case_id IS NOT NULL AND app_can_see_case(case_id));
DROP TABLE gaps, quote_revisions, quotes, invitations, rfq_draft_invitees, rfqs;
DROP FUNCTION quote_revisions_immutable(), quote_revisions_rules(), invitations_rules(), app_is_buyer(text), app_is_invited(text);
ALTER TABLE outbox_events DROP COLUMN supplier_org_id;
DELETE FROM platform_grants WHERE permission = 'org.status';
ALTER TABLE platform_grants DROP CONSTRAINT platform_grants_permission_check;
ALTER TABLE platform_grants ADD CONSTRAINT platform_grants_permission_check
  CHECK (permission IN ('tower.view', 'demo.control', 'jarvis.pause', 'review.queue'));
UPDATE case_assignments SET permissions = array_remove(array_remove(permissions, 'rfq.manage'), 'quote.submit');
ALTER TABLE case_assignments DROP CONSTRAINT case_assignments_permissions_check;
ALTER TABLE case_assignments ADD CONSTRAINT case_assignments_permissions_check
  CHECK (permissions <@ ARRAY['case.view', 'case.cancel']::text[]);
