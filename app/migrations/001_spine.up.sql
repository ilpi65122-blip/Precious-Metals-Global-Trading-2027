-- m1 Spine: identity, memberships, cases, assignments, audit, outbox, idempotency, demo clock.
-- SYNTHETIC DEMO. Design review 4.3.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pmgt_app') THEN CREATE ROLE pmgt_app NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pmgt_operator') THEN CREATE ROLE pmgt_operator NOLOGIN; END IF;
END $$;

CREATE TABLE demo_clock (
  id int PRIMARY KEY CHECK (id = 1),
  epoch timestamptz NOT NULL,
  current_at timestamptz NOT NULL,
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  CHECK (current_at >= epoch)
);

CREATE FUNCTION now_demo() RETURNS timestamptz LANGUAGE sql STABLE AS
$$ SELECT current_at FROM demo_clock WHERE id = 1 $$;

CREATE TABLE organizations (
  id uuid PRIMARY KEY,
  letter char(1) NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('trading', 'platform')),
  status text NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'suspended'))
);

CREATE TABLE users (
  id uuid PRIMARY KEY,
  persona_key text NOT NULL UNIQUE,
  display_name text NOT NULL,
  short_name text NOT NULL,
  sort_order int NOT NULL
);

CREATE TABLE memberships (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  org_id uuid NOT NULL REFERENCES organizations (id),
  title text NOT NULL,
  permissions text[] NOT NULL DEFAULT '{}'
    CHECK (permissions <@ ARRAY['rfq.create', 'quote.submit', 'members.revoke']::text[]),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users (id),
  revoke_reason text,
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (user_id, org_id),
  CHECK (status = 'active' OR (revoked_at IS NOT NULL AND revoke_reason IS NOT NULL))
);

CREATE TABLE platform_grants (
  user_id uuid NOT NULL REFERENCES users (id),
  permission text NOT NULL CHECK (permission IN ('tower.view', 'demo.control', 'jarvis.pause', 'review.queue')),
  granted_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, permission)
);

CREATE TABLE case_counters (
  year int PRIMARY KEY,
  last_no int NOT NULL DEFAULT 0 CHECK (last_no BETWEEN 0 AND 999)
);

CREATE TABLE cases (
  id text PRIMARY KEY CHECK (id ~ '^PMGT-2027-[0-9]{3}$'),
  buyer_org_id uuid NOT NULL REFERENCES organizations (id),
  status text NOT NULL CHECK (status IN ('Draft', 'Request issued', 'Quotes under review', 'Correction requested',
    'Revised quote under review', 'Discussion open', 'Closed', 'Expired', 'Cancelled', 'Superseded')),
  responsible_user_id uuid REFERENCES users (id),
  next_action text,
  deadline timestamptz,
  open_gaps int NOT NULL DEFAULT 0 CHECK (open_gaps >= 0),
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL,
  created_by uuid NOT NULL REFERENCES users (id),
  next_action_changed_at timestamptz NOT NULL
);

CREATE TABLE case_assignments (
  id uuid PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases (id),
  user_id uuid NOT NULL,
  org_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('buyer', 'supplier')),
  permissions text[] NOT NULL DEFAULT '{}'
    CHECK (permissions <@ ARRAY['case.view', 'case.cancel']::text[]),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  expires_at timestamptz,
  created_at timestamptz NOT NULL,
  UNIQUE (case_id, user_id),
  FOREIGN KEY (user_id, org_id) REFERENCES memberships (user_id, org_id)
);
CREATE INDEX case_assignments_user ON case_assignments (user_id, status);

CREATE TABLE audit_events (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL,
  actor_user_id uuid REFERENCES users (id),
  actor_org_id uuid REFERENCES organizations (id),
  action text NOT NULL,
  case_id text,
  case_version int,
  target_type text,
  target_id text,
  result text NOT NULL CHECK (result IN ('ok', 'denied')),
  status_code int NOT NULL,
  reason_code text,
  reason_text text,
  before jsonb,
  after jsonb
);
CREATE INDEX audit_events_case ON audit_events (case_id);

CREATE FUNCTION audit_events_immutable() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'audit_events is append-only (% refused)', TG_OP; END $$;
CREATE TRIGGER audit_events_no_update BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_immutable();
CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION audit_events_immutable();

CREATE TABLE outbox_events (
  seq bigserial PRIMARY KEY,
  type text NOT NULL,
  case_id text REFERENCES cases (id),
  case_version int,
  target_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL
);
CREATE INDEX outbox_events_case ON outbox_events (case_id);

CREATE TABLE idempotency_keys (
  actor_user_id uuid NOT NULL REFERENCES users (id),
  action text NOT NULL,
  key text NOT NULL CHECK (length(key) BETWEEN 1 AND 100),
  payload_hash text NOT NULL,
  status_code int NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (actor_user_id, action, key)
);
