-- m1 Spine: row-level security (second layer) and the operator's metadata views. Design review 4.3.

CREATE FUNCTION app_user() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
CREATE FUNCTION app_org() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;

-- True when the reader (app.user_id in app.org_id) has an active membership and an active assignment on the case.
CREATE FUNCTION app_can_see_case(p_case_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM case_assignments a
    JOIN memberships m ON m.user_id = a.user_id AND m.org_id = a.org_id
    WHERE a.case_id = p_case_id AND a.user_id = app_user() AND a.org_id = app_org()
      AND a.status = 'active' AND m.status = 'active'
      AND (a.expires_at IS NULL OR a.expires_at > now_demo())
  )
$$;

CREATE FUNCTION app_member_active() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM memberships WHERE user_id = app_user() AND org_id = app_org() AND status = 'active')
$$;

GRANT USAGE ON SCHEMA public TO pmgt_app, pmgt_operator;
GRANT EXECUTE ON FUNCTION now_demo(), app_user(), app_org(), app_can_see_case(text), app_member_active()
  TO pmgt_app, pmgt_operator;

GRANT SELECT ON organizations, users, memberships, platform_grants, cases, case_assignments,
  audit_events, outbox_events, demo_clock TO pmgt_app;
GRANT SELECT ON demo_clock TO pmgt_operator;

ALTER TABLE cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_grants ENABLE ROW LEVEL SECURITY;

CREATE POLICY cases_read ON cases FOR SELECT TO pmgt_app USING (app_can_see_case(id));
CREATE POLICY assignments_read ON case_assignments FOR SELECT TO pmgt_app USING (app_can_see_case(case_id));
CREATE POLICY outbox_read ON outbox_events FOR SELECT TO pmgt_app
  USING (case_id IS NOT NULL AND app_can_see_case(case_id));
CREATE POLICY audit_read ON audit_events FOR SELECT TO pmgt_app
  USING (app_member_active() AND actor_org_id = app_org() AND (case_id IS NULL OR app_can_see_case(case_id)));
CREATE POLICY memberships_read ON memberships FOR SELECT TO pmgt_app
  USING (app_member_active() AND org_id = app_org());
CREATE POLICY grants_read ON platform_grants FOR SELECT TO pmgt_app USING (user_id = app_user());

-- Operator metadata only (A18): no terms, notes, reasons or before/after values.
CREATE VIEW case_metadata AS
  SELECT c.id AS case_id, c.status,
         coalesce(u.short_name || ' (' || o.letter || ')', '—') AS responsible,
         c.deadline, c.open_gaps, c.version, c.next_action_changed_at,
         (c.next_action IS NOT NULL AND now_demo() - c.next_action_changed_at > interval '24 hours') AS stalled
  FROM cases c
  LEFT JOIN users u ON u.id = c.responsible_user_id
  LEFT JOIN case_assignments a ON a.case_id = c.id AND a.user_id = c.responsible_user_id
  LEFT JOIN organizations o ON o.id = a.org_id;

CREATE VIEW audit_metadata AS
  SELECT e.id, e.at, coalesce(u.short_name, '—') AS actor, coalesce(o.letter::text, '—') AS actor_org,
         e.action, e.case_id, e.result
  FROM audit_events e
  LEFT JOIN users u ON u.id = e.actor_user_id
  LEFT JOIN organizations o ON o.id = e.actor_org_id;

GRANT SELECT ON case_metadata, audit_metadata TO pmgt_operator;
