-- m2 Requests and quotes: rfqs, invitations, quotes, immutable revisions, gaps; privacy by RLS.
-- SYNTHETIC DEMO. Design review 4.3. Amounts and masses are numeric, never floats.

ALTER TABLE case_assignments DROP CONSTRAINT case_assignments_permissions_check;
ALTER TABLE case_assignments ADD CONSTRAINT case_assignments_permissions_check
  CHECK (permissions <@ ARRAY['case.view', 'case.cancel', 'rfq.manage', 'quote.submit']::text[]);

ALTER TABLE platform_grants DROP CONSTRAINT platform_grants_permission_check;
ALTER TABLE platform_grants ADD CONSTRAINT platform_grants_permission_check
  CHECK (permission IN ('tower.view', 'demo.control', 'jarvis.pause', 'review.queue', 'org.status'));

-- Which supplier organization an event is about (null = everyone on the case may read it).
ALTER TABLE outbox_events ADD COLUMN supplier_org_id uuid REFERENCES organizations (id);

CREATE TABLE rfqs (
  id uuid PRIMARY KEY,
  case_id text NOT NULL UNIQUE REFERENCES cases (id),
  buyer_org_id uuid NOT NULL REFERENCES organizations (id),
  number text NOT NULL UNIQUE CHECK (number ~ '^RFQ-[0-9]{4}$'),
  status text NOT NULL CHECK (status IN ('draft', 'open', 'closed_selected', 'expired', 'cancelled', 'superseded')),
  metal text NOT NULL CHECK (length(metal) BETWEEN 1 AND 80),
  gross_g numeric(14,3) NOT NULL CHECK (gross_g > 0),
  fineness numeric(5,1) NOT NULL CHECK (fineness > 0 AND fineness <= 1000),
  fine_g numeric(14,3) NOT NULL,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  price_basis text NOT NULL CHECK (price_basis IN ('per fine gram', 'per gross gram')),
  region text NOT NULL CHECK (length(region) BETWEEN 1 AND 80),
  delivery_from timestamptz NOT NULL,
  delivery_to timestamptz NOT NULL,
  quote_deadline timestamptz NOT NULL,
  decide_by timestamptz NOT NULL,
  published_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (id, currency),
  CHECK (fine_g = round(gross_g * fineness / 1000, 3)),
  CHECK (delivery_from <= delivery_to),
  CHECK (quote_deadline < decide_by),
  CHECK (status = 'draft' OR published_at IS NOT NULL)
);

-- The buyer's ticks before publishing. Never readable by a supplier.
CREATE TABLE rfq_draft_invitees (
  rfq_id uuid NOT NULL REFERENCES rfqs (id),
  case_id text NOT NULL REFERENCES cases (id),
  supplier_org_id uuid NOT NULL REFERENCES organizations (id),
  PRIMARY KEY (rfq_id, supplier_org_id)
);

CREATE TABLE invitations (
  id uuid PRIMARY KEY,
  rfq_id uuid NOT NULL REFERENCES rfqs (id),
  case_id text NOT NULL REFERENCES cases (id),
  supplier_org_id uuid NOT NULL REFERENCES organizations (id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'quoted', 'closed', 'revoked')),
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  invited_at timestamptz NOT NULL,
  invited_by uuid NOT NULL REFERENCES users (id),
  revoked_at timestamptz,
  revoke_reason text,
  UNIQUE (rfq_id, supplier_org_id),
  CHECK (status <> 'revoked' OR (revoked_at IS NOT NULL AND revoke_reason IS NOT NULL))
);

CREATE FUNCTION invitations_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r rfqs%ROWTYPE; o organizations%ROWTYPE;
BEGIN
  SELECT * INTO r FROM rfqs WHERE id = NEW.rfq_id;
  SELECT * INTO o FROM organizations WHERE id = NEW.supplier_org_id;
  IF r.status <> 'open' THEN RAISE EXCEPTION 'invitation refused: the request is not open'; END IF;
  IF now_demo() >= r.quote_deadline THEN RAISE EXCEPTION 'invitation refused: the quote deadline has passed'; END IF;
  IF o.status <> 'approved' OR o.kind <> 'trading' THEN RAISE EXCEPTION 'invitation refused: the organization is not an approved trading organization'; END IF;
  IF o.id = r.buyer_org_id THEN RAISE EXCEPTION 'invitation refused: a buyer cannot invite its own organization'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER invitations_rules BEFORE INSERT ON invitations FOR EACH ROW EXECUTE FUNCTION invitations_rules();

CREATE TABLE quotes (
  id uuid PRIMARY KEY,
  invitation_id uuid NOT NULL UNIQUE REFERENCES invitations (id),
  rfq_id uuid NOT NULL REFERENCES rfqs (id),
  case_id text NOT NULL REFERENCES cases (id),
  supplier_org_id uuid NOT NULL REFERENCES organizations (id),
  status text NOT NULL CHECK (status IN ('under_review', 'correction_requested', 'withdrawn', 'expired', 'selected', 'not_selected')),
  current_revision_no int NOT NULL CHECK (current_revision_no >= 1),
  created_at timestamptz NOT NULL,
  ended_at timestamptz
);

CREATE TABLE quote_revisions (
  id uuid PRIMARY KEY,
  quote_id uuid NOT NULL REFERENCES quotes (id),
  rfq_id uuid NOT NULL,
  case_id text NOT NULL REFERENCES cases (id),
  supplier_org_id uuid NOT NULL REFERENCES organizations (id),
  revision_no int NOT NULL CHECK (revision_no >= 1),
  currency text NOT NULL,
  price_basis text NOT NULL CHECK (price_basis IN ('per fine gram', 'per gross gram')),
  unit_price numeric(20,4) NOT NULL CHECK (unit_price > 0),
  goods_total numeric(20,2) NOT NULL CHECK (goods_total > 0),
  freight numeric(20,2) CHECK (freight >= 0),                                                    -- null = not stated (a gap), never zero
  insurance text CHECK (insurance IN ('in freight', 'included in price', 'excluded')),           -- null = not stated
  tax_status text CHECK (tax_status IN ('excluded', 'included')),                                -- null = not stated
  valid_until timestamptz NOT NULL,
  submitted_at timestamptz NOT NULL,
  submitted_by uuid NOT NULL REFERENCES users (id),
  UNIQUE (quote_id, revision_no),
  FOREIGN KEY (rfq_id, currency) REFERENCES rfqs (id, currency)
);

CREATE FUNCTION quote_revisions_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r rfqs%ROWTYPE; q quotes%ROWTYPE; o organizations%ROWTYPE;
BEGIN
  SELECT * INTO q FROM quotes WHERE id = NEW.quote_id;
  SELECT * INTO r FROM rfqs WHERE id = NEW.rfq_id;
  SELECT * INTO o FROM organizations WHERE id = NEW.supplier_org_id;
  IF o.status <> 'approved' THEN RAISE EXCEPTION 'revision refused: the supplier organization is not active'; END IF;
  IF NOT EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = NEW.submitted_by AND m.org_id = NEW.supplier_org_id AND m.status = 'active') THEN
    RAISE EXCEPTION 'revision refused: the submitter has no active membership'; END IF;
  IF r.status <> 'open' THEN RAISE EXCEPTION 'revision refused: the request is not open'; END IF;
  IF q.status IN ('expired', 'withdrawn', 'selected', 'not_selected') THEN RAISE EXCEPTION 'revision refused: the quote is %', q.status; END IF;
  IF now_demo() >= r.quote_deadline AND NOT (q.status = 'correction_requested' AND now_demo() < r.decide_by) THEN
    RAISE EXCEPTION 'revision refused: outside the revision window'; END IF;
  IF NEW.price_basis <> r.price_basis THEN RAISE EXCEPTION 'revision refused: price basis differs from the request'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER quote_revisions_rules BEFORE INSERT ON quote_revisions FOR EACH ROW EXECUTE FUNCTION quote_revisions_rules();

CREATE FUNCTION quote_revisions_immutable() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'quote_revisions is append-only (% refused)', TG_OP; END $$;
CREATE TRIGGER quote_revisions_no_update BEFORE UPDATE OR DELETE ON quote_revisions
  FOR EACH ROW EXECUTE FUNCTION quote_revisions_immutable();
CREATE TRIGGER quote_revisions_no_truncate BEFORE TRUNCATE ON quote_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION quote_revisions_immutable();

CREATE TABLE gaps (
  id uuid PRIMARY KEY,
  revision_id uuid NOT NULL REFERENCES quote_revisions (id),
  quote_id uuid NOT NULL REFERENCES quotes (id),
  case_id text NOT NULL REFERENCES cases (id),
  supplier_org_id uuid NOT NULL REFERENCES organizations (id),
  field text NOT NULL CHECK (field IN ('freight', 'insurance', 'tax')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed_by_revision', 'acknowledged_into_room')),
  UNIQUE (revision_id, field)
);

-- ---------- Access: second layer ----------
-- Reader's organization is the buyer of the case, and the reader can see the case.
CREATE FUNCTION app_is_buyer(p_case_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT app_can_see_case(p_case_id) AND EXISTS (SELECT 1 FROM cases c WHERE c.id = p_case_id AND c.buyer_org_id = app_org())
$$;
-- Reader's organization holds an invitation on the case that is not revoked, and the reader can see the case.
CREATE FUNCTION app_is_invited(p_case_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT app_can_see_case(p_case_id) AND EXISTS (
    SELECT 1 FROM invitations i WHERE i.case_id = p_case_id AND i.supplier_org_id = app_org() AND i.status <> 'revoked')
$$;
GRANT EXECUTE ON FUNCTION app_is_buyer(text), app_is_invited(text) TO pmgt_app;

GRANT SELECT ON rfqs, rfq_draft_invitees, invitations, quotes, quote_revisions, gaps TO pmgt_app;
ALTER TABLE rfqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE rfq_draft_invitees ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE quote_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE gaps ENABLE ROW LEVEL SECURITY;

CREATE POLICY rfqs_read ON rfqs FOR SELECT TO pmgt_app
  USING (app_is_buyer(case_id) OR (status <> 'draft' AND app_is_invited(case_id)));
CREATE POLICY rfq_draft_invitees_read ON rfq_draft_invitees FOR SELECT TO pmgt_app USING (app_is_buyer(case_id));
CREATE POLICY invitations_read ON invitations FOR SELECT TO pmgt_app
  USING (app_is_buyer(case_id) OR (supplier_org_id = app_org() AND status <> 'revoked' AND app_can_see_case(case_id)));
CREATE POLICY quotes_read ON quotes FOR SELECT TO pmgt_app
  USING (app_is_buyer(case_id) OR (supplier_org_id = app_org() AND app_is_invited(case_id)));
CREATE POLICY quote_revisions_read ON quote_revisions FOR SELECT TO pmgt_app
  USING (app_is_buyer(case_id) OR (supplier_org_id = app_org() AND app_is_invited(case_id)));
CREATE POLICY gaps_read ON gaps FOR SELECT TO pmgt_app
  USING (app_is_buyer(case_id) OR (supplier_org_id = app_org() AND app_is_invited(case_id)));

-- Events about one supplier are readable by the buyer and by that supplier only.
DROP POLICY outbox_read ON outbox_events;
CREATE POLICY outbox_read ON outbox_events FOR SELECT TO pmgt_app
  USING (case_id IS NOT NULL AND app_can_see_case(case_id)
         AND (supplier_org_id IS NULL OR supplier_org_id = app_org() OR app_is_buyer(case_id)));

-- A supplier must not learn from the case row or the assignment list that other suppliers exist:
-- the case row (status, version, gap count) is for the buyer's organization only; a supplier reads
-- its own slice through the view supplier_cases; assignments are visible to the buyer and to one's own organization.
DROP POLICY cases_read ON cases;
CREATE POLICY cases_read ON cases FOR SELECT TO pmgt_app USING (buyer_org_id = app_org() AND app_can_see_case(id));
DROP POLICY assignments_read ON case_assignments;
CREATE POLICY assignments_read ON case_assignments FOR SELECT TO pmgt_app
  USING (app_can_see_case(case_id) AND (org_id = app_org() OR app_is_buyer(case_id)));
CREATE VIEW supplier_cases AS
  SELECT c.id AS case_id, c.created_at, bo.name AS buyer_name, bo.letter AS buyer_letter, bu.short_name AS buyer_person
    FROM cases c JOIN organizations bo ON bo.id = c.buyer_org_id JOIN users bu ON bu.id = c.created_by
   WHERE app_is_invited(c.id);
GRANT SELECT ON supplier_cases TO pmgt_app;

-- Operator: organization names and status only (to suspend or reinstate one); still no price or term.
CREATE VIEW org_metadata AS SELECT id, letter, name, kind, status FROM organizations;
GRANT SELECT ON org_metadata TO pmgt_operator;

-- "Invited suppliers" when a case waits for quotes (no single responsible person).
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
