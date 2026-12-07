-- m3 Compare and correct (design review 4.2, 4.3): immutable comparison snapshots and correction requests.
-- SYNTHETIC DEMO. Amounts inside `figures` are decimal strings taken from numeric columns, never floats.

-- What the buyer reviewed: the set of current revisions and their figures at that moment.
-- "current" or "out of date" is computed (hash against the live set), never stored.
CREATE TABLE comparison_snapshots (
  id uuid PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases (id),
  rfq_id uuid NOT NULL REFERENCES rfqs (id),
  seq int NOT NULL CHECK (seq >= 1),
  revision_ids uuid[] NOT NULL CHECK (cardinality(revision_ids) >= 1),
  figures jsonb NOT NULL,
  hash text NOT NULL CHECK (hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL,
  created_by uuid NOT NULL REFERENCES users (id),
  UNIQUE (case_id, hash),
  UNIQUE (case_id, seq)
);
CREATE FUNCTION comparison_snapshots_immutable() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'comparison_snapshots is append-only (% refused)', TG_OP; END $$;
CREATE TRIGGER comparison_snapshots_no_update BEFORE UPDATE OR DELETE ON comparison_snapshots
  FOR EACH ROW EXECUTE FUNCTION comparison_snapshots_immutable();
CREATE TRIGGER comparison_snapshots_no_truncate BEFORE TRUNCATE ON comparison_snapshots
  FOR EACH STATEMENT EXECUTE FUNCTION comparison_snapshots_immutable();

-- The buyer returns one revision to its supplier with a reason. Once per revision; the revision is kept.
CREATE TABLE correction_requests (
  id uuid PRIMARY KEY,
  revision_id uuid NOT NULL UNIQUE REFERENCES quote_revisions (id),
  quote_id uuid NOT NULL REFERENCES quotes (id),
  case_id text NOT NULL REFERENCES cases (id),
  supplier_org_id uuid NOT NULL REFERENCES organizations (id),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  requested_at timestamptz NOT NULL,
  requested_by uuid NOT NULL REFERENCES users (id)
);
CREATE FUNCTION correction_requests_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE q quotes%ROWTYPE; r rfqs%ROWTYPE; rev quote_revisions%ROWTYPE;
BEGIN
  SELECT * INTO rev FROM quote_revisions WHERE id = NEW.revision_id;
  SELECT * INTO q FROM quotes WHERE id = NEW.quote_id;
  SELECT * INTO r FROM rfqs WHERE id = q.rfq_id;
  IF rev.quote_id <> NEW.quote_id OR q.case_id <> NEW.case_id OR q.supplier_org_id <> NEW.supplier_org_id THEN
    RAISE EXCEPTION 'correction refused: the revision does not belong to that quote'; END IF;
  IF rev.revision_no <> q.current_revision_no THEN RAISE EXCEPTION 'correction refused: the revision is not the current one'; END IF;
  IF q.status <> 'under_review' THEN RAISE EXCEPTION 'correction refused: the quote is %', q.status; END IF;
  IF r.status <> 'open' OR now_demo() >= r.decide_by THEN RAISE EXCEPTION 'correction refused: the request is not open for decisions'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER correction_requests_rules BEFORE INSERT ON correction_requests FOR EACH ROW EXECUTE FUNCTION correction_requests_rules();
CREATE FUNCTION correction_requests_immutable() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'correction_requests is append-only (% refused)', TG_OP; END $$;
CREATE TRIGGER correction_requests_no_update BEFORE UPDATE OR DELETE ON correction_requests
  FOR EACH ROW EXECUTE FUNCTION correction_requests_immutable();
CREATE TRIGGER correction_requests_no_truncate BEFORE TRUNCATE ON correction_requests
  FOR EACH STATEMENT EXECUTE FUNCTION correction_requests_immutable();

-- Access: snapshots are the buyer's; a correction request is read by the buyer and by that supplier (while invited).
GRANT SELECT ON comparison_snapshots, correction_requests TO pmgt_app;
ALTER TABLE comparison_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE correction_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY comparison_snapshots_read ON comparison_snapshots FOR SELECT TO pmgt_app USING (app_is_buyer(case_id));
CREATE POLICY correction_requests_read ON correction_requests FOR SELECT TO pmgt_app
  USING (app_is_buyer(case_id) OR (supplier_org_id = app_org() AND app_is_invited(case_id)));

-- An event about the buyer's own review work (a saved comparison) is for the buyer's organization only:
-- a supplier must not learn that the buyer compared, when, or how many quotes there were.
ALTER TABLE outbox_events ADD COLUMN buyer_only boolean NOT NULL DEFAULT false;
DROP POLICY outbox_read ON outbox_events;
CREATE POLICY outbox_read ON outbox_events FOR SELECT TO pmgt_app
  USING (case_id IS NOT NULL AND app_can_see_case(case_id)
         AND (app_is_buyer(case_id) OR (NOT buyer_only AND (supplier_org_id IS NULL OR supplier_org_id = app_org()))));
