-- m5 JARVIS (simulated): a separate worker program reads events through a token-protected service route and proposes
-- tasks and drafts; a named person reviews every draft. Design review 3.4 step 4, 4.2 (task / draft), 4.3 "JARVIS
-- isolation", 4.4. SYNTHETIC DEMO: rule-based text, no AI model. JARVIS has no database login and no table grant.

-- Only the hash of the worker's token is stored (the token itself lives in memory or in the owner's .env).
CREATE TABLE service_tokens (
  name text PRIMARY KEY CHECK (name = 'jarvis'),
  token_hash text NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL
);

-- One row: is JARVIS paused, when was the worker last seen (real time), how many of its posts were refused.
CREATE TABLE jarvis_state (
  id int PRIMARY KEY CHECK (id = 1),
  paused boolean NOT NULL DEFAULT false,
  paused_by uuid REFERENCES users (id),
  changed_at timestamptz,
  last_seen_at timestamptz,
  refused int NOT NULL DEFAULT 0 CHECK (refused >= 0)
);
INSERT INTO jarvis_state (id) VALUES (1);

-- The event cursor: an event the worker has finished with. A replayed event creates nothing new (tasks are unique).
CREATE TABLE jarvis_event_acks (
  event_seq bigint PRIMARY KEY REFERENCES outbox_events (seq),
  acked_at timestamptz NOT NULL
);

-- "Ask JARVIS to explain": the buyer asks once per reviewed comparison (snapshot).
CREATE TABLE jarvis_requests (
  snapshot_id uuid PRIMARY KEY REFERENCES comparison_snapshots (id),
  case_id text NOT NULL REFERENCES cases (id),
  requested_by uuid NOT NULL REFERENCES users (id),
  requested_org_id uuid NOT NULL REFERENCES organizations (id),
  requested_at timestamptz NOT NULL
);

-- What JARVIS wrote for one person. Lines are text with citations; "out of date" is computed, never stored.
CREATE TABLE jarvis_tasks (
  id uuid PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases (id),
  kind text NOT NULL CHECK (kind IN ('comparison_explanation', 'revision_comparison', 'completeness_check', 'deadline_watch')),
  agent text NOT NULL CHECK (agent IN ('02', '04', 'orchestrator')),
  source_key text NOT NULL CHECK (length(source_key) BETWEEN 1 AND 100),
  snapshot_id uuid REFERENCES comparison_snapshots (id),
  revision_id uuid REFERENCES quote_revisions (id),
  audience_user_id uuid NOT NULL REFERENCES users (id),
  audience_org_id uuid NOT NULL REFERENCES organizations (id),
  lines jsonb NOT NULL CHECK (jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) BETWEEN 1 AND 12),
  event_seq bigint NOT NULL REFERENCES outbox_events (seq),
  created_at timestamptz NOT NULL,
  UNIQUE (source_key, kind)
);
CREATE FUNCTION jarvis_tasks_immutable() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'jarvis_tasks is append-only (% refused)', TG_OP; END $$;
CREATE TRIGGER jarvis_tasks_no_update BEFORE UPDATE OR DELETE ON jarvis_tasks FOR EACH ROW EXECUTE FUNCTION jarvis_tasks_immutable();
CREATE TRIGGER jarvis_tasks_no_truncate BEFORE TRUNCATE ON jarvis_tasks FOR EACH STATEMENT EXECUTE FUNCTION jarvis_tasks_immutable();

-- A text JARVIS drafted for a named reviewer, about one revision, addressed to one person. Nothing is sent: an
-- approval runs the engine's correction request. `superseded` is computed (the source changed), not stored.
CREATE TABLE jarvis_drafts (
  id uuid PRIMARY KEY,
  task_id uuid NOT NULL REFERENCES jarvis_tasks (id),
  case_id text NOT NULL REFERENCES cases (id),
  revision_id uuid NOT NULL REFERENCES quote_revisions (id),
  reviewer_user_id uuid NOT NULL REFERENCES users (id),
  reviewer_org_id uuid NOT NULL REFERENCES organizations (id),
  audience_user_id uuid NOT NULL REFERENCES users (id),
  audience_org_id uuid NOT NULL REFERENCES organizations (id),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'blocked')),
  final_body text CHECK (length(final_body) BETWEEN 1 AND 500),
  correction_id uuid REFERENCES correction_requests (id),
  decided_at timestamptz,
  decided_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL,
  UNIQUE (task_id, audience_user_id),
  CHECK ((status = 'pending') = (decided_at IS NULL)),
  CHECK ((status = 'approved') = (correction_id IS NOT NULL))
);
CREATE FUNCTION jarvis_drafts_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'jarvis_drafts: no delete'; END IF;
  IF OLD.status <> 'pending' THEN RAISE EXCEPTION 'jarvis_drafts: a decided draft is final'; END IF;
  IF NEW.decided_by IS DISTINCT FROM OLD.reviewer_user_id THEN RAISE EXCEPTION 'jarvis_drafts: only the named reviewer decides'; END IF;
  IF NEW.id <> OLD.id OR NEW.task_id <> OLD.task_id OR NEW.case_id <> OLD.case_id OR NEW.revision_id <> OLD.revision_id
     OR NEW.reviewer_user_id <> OLD.reviewer_user_id OR NEW.reviewer_org_id <> OLD.reviewer_org_id
     OR NEW.audience_user_id <> OLD.audience_user_id OR NEW.audience_org_id <> OLD.audience_org_id OR NEW.body <> OLD.body
     OR NEW.created_at <> OLD.created_at THEN RAISE EXCEPTION 'jarvis_drafts: only the decision can be written'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER jarvis_drafts_rules BEFORE UPDATE OR DELETE ON jarvis_drafts FOR EACH ROW EXECUTE FUNCTION jarvis_drafts_rules();
CREATE FUNCTION jarvis_no_truncate() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'truncate refused'; END $$;
CREATE TRIGGER jarvis_drafts_no_truncate BEFORE TRUNCATE ON jarvis_drafts FOR EACH STATEMENT EXECUTE FUNCTION jarvis_no_truncate();

-- A local preview of a notification (design review A8): shown to one person on their desk. Nothing is sent anywhere.
CREATE TABLE notification_previews (
  id uuid PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases (id),
  user_id uuid NOT NULL REFERENCES users (id),
  org_id uuid NOT NULL REFERENCES organizations (id),
  kind text NOT NULL CHECK (kind IN ('correction.requested')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 700),
  created_at timestamptz NOT NULL
);
CREATE FUNCTION notification_previews_immutable() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'notification_previews is append-only (% refused)', TG_OP; END $$;
CREATE TRIGGER notification_previews_no_update BEFORE UPDATE OR DELETE ON notification_previews FOR EACH ROW EXECUTE FUNCTION notification_previews_immutable();
CREATE TRIGGER notification_previews_no_truncate BEFORE TRUNCATE ON notification_previews FOR EACH STATEMENT EXECUTE FUNCTION notification_previews_immutable();

-- Access. A task: only the person it was written for, while they can still see the case (a supplier: while invited).
-- A draft: only its named reviewer. The person a draft is addressed to never reads the draft.
GRANT SELECT ON jarvis_requests, jarvis_tasks, jarvis_drafts, notification_previews TO pmgt_app;
ALTER TABLE service_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE jarvis_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE jarvis_event_acks ENABLE ROW LEVEL SECURITY;
ALTER TABLE jarvis_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE jarvis_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE jarvis_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_previews ENABLE ROW LEVEL SECURITY;
CREATE POLICY jarvis_requests_read ON jarvis_requests FOR SELECT TO pmgt_app USING (app_is_buyer(case_id));
CREATE POLICY jarvis_tasks_read ON jarvis_tasks FOR SELECT TO pmgt_app
  USING (audience_user_id = app_user() AND audience_org_id = app_org() AND (app_is_buyer(case_id) OR app_is_invited(case_id)));
CREATE POLICY jarvis_drafts_read ON jarvis_drafts FOR SELECT TO pmgt_app
  USING (reviewer_user_id = app_user() AND reviewer_org_id = app_org() AND app_is_buyer(case_id));
CREATE POLICY notification_previews_read ON notification_previews FOR SELECT TO pmgt_app
  USING (user_id = app_user() AND org_id = app_org() AND (app_is_buyer(case_id) OR app_is_invited(case_id)));

-- The operator sees counts only: no JARVIS text, no names, no case ids.
CREATE VIEW jarvis_health AS
  SELECT s.paused, s.last_seen_at, s.refused,
         (SELECT count(*)::int FROM outbox_events e WHERE NOT EXISTS (SELECT 1 FROM jarvis_event_acks a WHERE a.event_seq = e.seq)) AS events_behind,
         (SELECT count(*)::int FROM jarvis_drafts d WHERE d.status = 'pending') AS drafts_pending,
         (SELECT count(*)::int FROM jarvis_tasks) AS tasks_total
    FROM jarvis_state s WHERE s.id = 1;
GRANT SELECT ON jarvis_health TO pmgt_operator;

-- What anyone signed in may know about JARVIS itself: paused, online (the worker was seen in the last 10 real
-- seconds) or offline. No counts, no text.
CREATE FUNCTION jarvis_status() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN s.paused THEN 'paused' WHEN s.last_seen_at > clock_timestamp() - interval '10 seconds' THEN 'online' ELSE 'offline' END
    FROM jarvis_state s WHERE s.id = 1
$$;
GRANT EXECUTE ON FUNCTION jarvis_status() TO pmgt_app, pmgt_operator;
