-- Undo m5 JARVIS (simulated). JARVIS tasks, drafts and notification previews are lost; quotes and corrections stay.
DROP FUNCTION jarvis_status();
DROP VIEW jarvis_health;
DROP TABLE notification_previews;
DROP FUNCTION notification_previews_immutable();
DROP TABLE jarvis_drafts;
DROP FUNCTION jarvis_drafts_rules();
DROP FUNCTION jarvis_no_truncate();
DROP TABLE jarvis_tasks;
DROP FUNCTION jarvis_tasks_immutable();
DROP TABLE jarvis_requests;
DROP TABLE jarvis_event_acks;
DROP TABLE jarvis_state;
DROP TABLE service_tokens;
