-- Reverses 005_discussion_room. Run only on a demo database: rooms, messages, agenda and notes are dropped.
DROP VIEW supplier_cases;
CREATE VIEW supplier_cases AS
  SELECT c.id AS case_id, c.created_at, bo.name AS buyer_name, bo.letter AS buyer_letter, bu.short_name AS buyer_person
    FROM cases c JOIN organizations bo ON bo.id = c.buyer_org_id JOIN users bu ON bu.id = c.created_by
   WHERE app_is_invited(c.id);
GRANT SELECT ON supplier_cases TO pmgt_app;
CREATE OR REPLACE VIEW case_metadata AS
  SELECT c.id AS case_id, c.status,
         CASE WHEN c.status = 'Request issued' THEN 'Invited suppliers'
              ELSE coalesce(u.short_name || ' (' || o.letter || ')', '—') END AS responsible,
         c.deadline, c.open_gaps, c.version, c.next_action_changed_at,
         (c.next_action IS NOT NULL AND now_demo() - c.next_action_changed_at > interval '24 hours') AS stalled
  FROM cases c
  LEFT JOIN users u ON u.id = c.responsible_user_id
  LEFT JOIN case_assignments a ON a.case_id = c.id AND a.user_id = c.responsible_user_id
  LEFT JOIN organizations o ON o.id = a.org_id;
DROP FUNCTION room_participant_state(uuid, uuid);
DROP FUNCTION room_responsible(text);
DROP POLICY outbox_read ON outbox_events;
CREATE POLICY outbox_read ON outbox_events FOR SELECT TO pmgt_app
  USING (case_id IS NOT NULL AND app_can_see_case(case_id)
         AND (app_is_buyer(case_id) OR (NOT buyer_only AND (supplier_org_id IS NULL OR supplier_org_id = app_org()))));
ALTER TABLE outbox_events DROP COLUMN private_org_id;
ALTER TABLE outbox_events DROP COLUMN room_id;
DROP TABLE room_notes;
DROP TABLE room_messages;
DROP TABLE room_agenda_items;
DROP TABLE room_participants;
DROP TABLE rooms;
DROP FUNCTION app_in_room(uuid);
DROP FUNCTION room_rows_immutable();
DROP FUNCTION room_agenda_items_keep();
DROP FUNCTION room_write_rules();
DROP FUNCTION room_participants_rules();
DROP FUNCTION rooms_no_truncate();
DROP FUNCTION rooms_rules();
ALTER TABLE quote_revisions DROP CONSTRAINT quote_revisions_id_rfq;
