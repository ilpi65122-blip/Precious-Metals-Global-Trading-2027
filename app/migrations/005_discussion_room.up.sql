-- m4 Open discussion and room (design review 3.3, 3.4 "Step 5", 4.2, 4.3): one private room per request,
-- participants by user, agenda, thread, private notes. SYNTHETIC DEMO.
-- Opening a room does not accept a quote, place an order or move funds: no such table exists.

ALTER TABLE quote_revisions ADD CONSTRAINT quote_revisions_id_rfq UNIQUE (id, rfq_id);

CREATE TABLE rooms (
  id uuid PRIMARY KEY,
  case_id text NOT NULL UNIQUE REFERENCES cases (id),
  rfq_id uuid NOT NULL UNIQUE REFERENCES rfqs (id),                 -- one room per request (decision D-1)
  quote_id uuid NOT NULL UNIQUE REFERENCES quotes (id),
  selected_revision_id uuid NOT NULL,
  snapshot_id uuid NOT NULL REFERENCES comparison_snapshots (id),
  buyer_org_id uuid NOT NULL REFERENCES organizations (id),
  supplier_org_id uuid NOT NULL REFERENCES organizations (id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  case_version int NOT NULL CHECK (case_version >= 1),              -- the case version after the last room action (shown in the room)
  opened_at timestamptz NOT NULL,
  opened_by uuid NOT NULL REFERENCES users (id),
  closed_at timestamptz,
  closed_by uuid REFERENCES users (id),
  close_reason text CHECK (length(close_reason) BETWEEN 1 AND 500),
  FOREIGN KEY (selected_revision_id, rfq_id) REFERENCES quote_revisions (id, rfq_id),
  CHECK (buyer_org_id <> supplier_org_id),
  CHECK ((status = 'closed') = (closed_at IS NOT NULL AND closed_by IS NOT NULL AND close_reason IS NOT NULL))
);

-- The room can be opened only on the quote's current revision, while the request is open, with a snapshot of the same case.
CREATE FUNCTION rooms_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE q quotes%ROWTYPE; r rfqs%ROWTYPE; rev quote_revisions%ROWTYPE; s comparison_snapshots%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO rev FROM quote_revisions WHERE id = NEW.selected_revision_id;
    SELECT * INTO q FROM quotes WHERE id = NEW.quote_id;
    SELECT * INTO r FROM rfqs WHERE id = NEW.rfq_id;
    SELECT * INTO s FROM comparison_snapshots WHERE id = NEW.snapshot_id;
    IF rev.quote_id <> q.id OR rev.revision_no <> q.current_revision_no THEN RAISE EXCEPTION 'room refused: the revision is not the current one'; END IF;
    IF q.status <> 'under_review' THEN RAISE EXCEPTION 'room refused: the quote is %', q.status; END IF;
    IF r.status <> 'open' OR now_demo() >= r.decide_by THEN RAISE EXCEPTION 'room refused: the request is not open for decisions'; END IF;
    IF rev.valid_until <= now_demo() THEN RAISE EXCEPTION 'room refused: the quote is no longer valid'; END IF;
    IF s.case_id <> NEW.case_id OR NOT (NEW.selected_revision_id = ANY (s.revision_ids)) THEN RAISE EXCEPTION 'room refused: the snapshot does not hold this revision'; END IF;
    IF NEW.supplier_org_id <> q.supplier_org_id OR NEW.buyer_org_id <> r.buyer_org_id OR NEW.case_id <> r.case_id THEN RAISE EXCEPTION 'room refused: wrong organizations'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'rooms cannot be deleted'; END IF;
  -- UPDATE: what was selected never changes; a closed room never changes.
  IF OLD.status = 'closed' THEN RAISE EXCEPTION 'the room is closed'; END IF;
  IF (NEW.id, NEW.case_id, NEW.rfq_id, NEW.quote_id, NEW.selected_revision_id, NEW.snapshot_id, NEW.buyer_org_id, NEW.supplier_org_id, NEW.opened_at, NEW.opened_by)
     IS DISTINCT FROM (OLD.id, OLD.case_id, OLD.rfq_id, OLD.quote_id, OLD.selected_revision_id, OLD.snapshot_id, OLD.buyer_org_id, OLD.supplier_org_id, OLD.opened_at, OLD.opened_by)
  THEN RAISE EXCEPTION 'the selected revision of a room is immutable'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER rooms_rules BEFORE INSERT OR UPDATE OR DELETE ON rooms FOR EACH ROW EXECUTE FUNCTION rooms_rules();
CREATE FUNCTION rooms_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'room tables cannot be truncated'; END $$;
CREATE TRIGGER rooms_no_truncate BEFORE TRUNCATE ON rooms FOR EACH STATEMENT EXECUTE FUNCTION rooms_no_truncate();

-- Participants are people, not organizations: another member of the same organization has no access.
CREATE TABLE room_participants (
  room_id uuid NOT NULL REFERENCES rooms (id),
  case_id text NOT NULL REFERENCES cases (id),
  user_id uuid NOT NULL,
  org_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  added_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users (id),
  revoke_reason text CHECK (length(revoke_reason) BETWEEN 1 AND 500),
  PRIMARY KEY (room_id, user_id),
  FOREIGN KEY (user_id, org_id) REFERENCES memberships (user_id, org_id),
  CHECK ((status = 'revoked') = (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoke_reason IS NOT NULL))
);
CREATE FUNCTION room_participants_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r rooms%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'room participants cannot be deleted'; END IF;
  SELECT * INTO r FROM rooms WHERE id = NEW.room_id;
  IF NEW.org_id NOT IN (r.buyer_org_id, r.supplier_org_id) OR NEW.case_id <> r.case_id THEN RAISE EXCEPTION 'participant refused: not an organization of this room'; END IF;
  IF TG_OP = 'UPDATE' AND (OLD.status = 'revoked' OR (NEW.room_id, NEW.user_id, NEW.org_id, NEW.added_at) IS DISTINCT FROM (OLD.room_id, OLD.user_id, OLD.org_id, OLD.added_at))
  THEN RAISE EXCEPTION 'a revoked participant is final'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER room_participants_rules BEFORE INSERT OR UPDATE OR DELETE ON room_participants FOR EACH ROW EXECUTE FUNCTION room_participants_rules();
CREATE TRIGGER room_participants_no_truncate BEFORE TRUNCATE ON room_participants FOR EACH STATEMENT EXECUTE FUNCTION rooms_no_truncate();

-- Only an active participant of an open room writes into it (checked again here, under the engine).
CREATE FUNCTION room_write_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r rooms%ROWTYPE; who uuid;
BEGIN
  SELECT * INTO r FROM rooms WHERE id = NEW.room_id;
  IF r.status <> 'open' THEN RAISE EXCEPTION 'the room is closed'; END IF;
  IF NEW.case_id <> r.case_id THEN RAISE EXCEPTION 'wrong case for this room'; END IF;
  who := CASE TG_ARGV[0] WHEN 'added_by' THEN (to_jsonb(NEW) ->> 'added_by')::uuid ELSE (to_jsonb(NEW) ->> 'author_user_id')::uuid END;
  IF TG_OP = 'UPDATE' THEN who := (to_jsonb(NEW) ->> 'resolved_by')::uuid; END IF;
  IF NOT EXISTS (SELECT 1 FROM room_participants p WHERE p.room_id = NEW.room_id AND p.user_id = who AND p.status = 'active') THEN
    RAISE EXCEPTION 'only an active participant writes in the room'; END IF;
  RETURN NEW;
END $$;

CREATE TABLE room_agenda_items (
  id uuid PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES rooms (id),
  case_id text NOT NULL REFERENCES cases (id),
  seq int NOT NULL CHECK (seq >= 1),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 200),
  source text NOT NULL CHECK (source IN ('participant', 'gap')),
  gap_id uuid UNIQUE REFERENCES gaps (id),                          -- an acknowledged gap carried into the room (decision D-2)
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  added_at timestamptz NOT NULL,
  added_by uuid NOT NULL REFERENCES users (id),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES users (id),
  UNIQUE (room_id, seq),
  CHECK ((source = 'gap') = (gap_id IS NOT NULL)),
  CHECK ((status = 'resolved') = (resolved_at IS NOT NULL AND resolved_by IS NOT NULL))
);
CREATE FUNCTION room_agenda_items_keep() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'agenda items cannot be deleted'; END IF;
  IF OLD.status = 'resolved' OR (NEW.id, NEW.room_id, NEW.seq, NEW.body, NEW.source, NEW.gap_id, NEW.added_at, NEW.added_by)
     IS DISTINCT FROM (OLD.id, OLD.room_id, OLD.seq, OLD.body, OLD.source, OLD.gap_id, OLD.added_at, OLD.added_by)
  THEN RAISE EXCEPTION 'an agenda item can only be marked resolved, once'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER room_agenda_items_keep BEFORE UPDATE OR DELETE ON room_agenda_items FOR EACH ROW EXECUTE FUNCTION room_agenda_items_keep();
CREATE TRIGGER room_agenda_items_rules BEFORE INSERT OR UPDATE ON room_agenda_items FOR EACH ROW EXECUTE FUNCTION room_write_rules('added_by');
CREATE TRIGGER room_agenda_items_no_truncate BEFORE TRUNCATE ON room_agenda_items FOR EACH STATEMENT EXECUTE FUNCTION rooms_no_truncate();

CREATE FUNCTION room_rows_immutable() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION '% is append-only (% refused)', TG_TABLE_NAME, TG_OP; END $$;

CREATE TABLE room_messages (
  id uuid PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES rooms (id),
  case_id text NOT NULL REFERENCES cases (id),
  seq int NOT NULL CHECK (seq >= 1),
  author_user_id uuid NOT NULL REFERENCES users (id),
  author_org_id uuid NOT NULL REFERENCES organizations (id),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  posted_at timestamptz NOT NULL,
  UNIQUE (room_id, seq)
);
CREATE TRIGGER room_messages_rules BEFORE INSERT ON room_messages FOR EACH ROW EXECUTE FUNCTION room_write_rules('author_user_id');
CREATE TRIGGER room_messages_no_update BEFORE UPDATE OR DELETE ON room_messages FOR EACH ROW EXECUTE FUNCTION room_rows_immutable();
CREATE TRIGGER room_messages_no_truncate BEFORE TRUNCATE ON room_messages FOR EACH STATEMENT EXECUTE FUNCTION room_rows_immutable();

-- Private notes: read only by the participants of the author's own organization.
CREATE TABLE room_notes (
  id uuid PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES rooms (id),
  case_id text NOT NULL REFERENCES cases (id),
  org_id uuid NOT NULL REFERENCES organizations (id),
  author_user_id uuid NOT NULL REFERENCES users (id),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL
);
CREATE TRIGGER room_notes_rules BEFORE INSERT ON room_notes FOR EACH ROW EXECUTE FUNCTION room_write_rules('author_user_id');
CREATE TRIGGER room_notes_no_update BEFORE UPDATE OR DELETE ON room_notes FOR EACH ROW EXECUTE FUNCTION room_rows_immutable();
CREATE TRIGGER room_notes_no_truncate BEFORE TRUNCATE ON room_notes FOR EACH STATEMENT EXECUTE FUNCTION room_rows_immutable();

-- ---------- Access: second layer ----------
-- The reader is an active participant of the room (as this person, in this organization) and can still see the case.
CREATE FUNCTION app_in_room(p_room_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM room_participants p
                  WHERE p.room_id = p_room_id AND p.user_id = app_user() AND p.org_id = app_org() AND p.status = 'active'
                    AND app_can_see_case(p.case_id))
$$;
GRANT EXECUTE ON FUNCTION app_in_room(uuid) TO pmgt_app;

GRANT SELECT ON rooms, room_participants, room_agenda_items, room_messages, room_notes TO pmgt_app;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_agenda_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY rooms_read ON rooms FOR SELECT TO pmgt_app USING (app_in_room(id));
CREATE POLICY room_participants_read ON room_participants FOR SELECT TO pmgt_app USING (app_in_room(room_id));
CREATE POLICY room_agenda_items_read ON room_agenda_items FOR SELECT TO pmgt_app USING (app_in_room(room_id));
CREATE POLICY room_messages_read ON room_messages FOR SELECT TO pmgt_app USING (app_in_room(room_id));
CREATE POLICY room_notes_read ON room_notes FOR SELECT TO pmgt_app USING (org_id = app_org() AND app_in_room(room_id));

-- Events of a room are read by its active participants only.
ALTER TABLE outbox_events ADD COLUMN room_id uuid REFERENCES rooms (id);
-- An event about a private note is read only inside the note's organization.
ALTER TABLE outbox_events ADD COLUMN private_org_id uuid REFERENCES organizations (id);
DROP POLICY outbox_read ON outbox_events;
CREATE POLICY outbox_read ON outbox_events FOR SELECT TO pmgt_app
  USING (case_id IS NOT NULL AND app_can_see_case(case_id)
         AND (room_id IS NULL OR app_in_room(room_id))
         AND (private_org_id IS NULL OR private_org_id = app_org())
         AND (app_is_buyer(case_id) OR (NOT buyer_only AND (supplier_org_id IS NULL OR supplier_org_id = app_org()))));

-- "Ana (A) and Cara (C)": the active participants of the case's room, buyer first (names only, no content).
CREATE FUNCTION room_responsible(p_case_id text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT string_agg(u.short_name || ' (' || o.letter || ')', ' and ' ORDER BY (p.org_id = r.buyer_org_id) DESC, u.short_name)
    FROM rooms r JOIN room_participants p ON p.room_id = r.id AND p.status = 'active'
    JOIN users u ON u.id = p.user_id JOIN organizations o ON o.id = p.org_id
    JOIN memberships m ON m.user_id = p.user_id AND m.org_id = p.org_id AND m.status = 'active'
   WHERE r.case_id = p_case_id
$$;
GRANT EXECUTE ON FUNCTION room_responsible(text) TO pmgt_app, pmgt_operator;

-- What a participant of the same room may know about another participant: 'active', 'revoked' (by the buyer, in the
-- room) or 'access_ended' (their own organization ended their membership). NULL for anyone outside the room.
CREATE FUNCTION room_participant_state(p_room_id uuid, p_user_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT CASE WHEN p.status = 'revoked' THEN 'revoked'
              WHEN EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = p.user_id AND m.org_id = p.org_id AND m.status = 'active') THEN 'active'
              ELSE 'access_ended' END
    FROM room_participants p WHERE p.room_id = p_room_id AND p.user_id = p_user_id AND app_in_room(p_room_id)
$$;
GRANT EXECUTE ON FUNCTION room_participant_state(uuid, uuid) TO pmgt_app;

CREATE OR REPLACE VIEW case_metadata AS
  SELECT c.id AS case_id, c.status,
         CASE WHEN c.status = 'Request issued' THEN 'Invited suppliers'
              WHEN c.status = 'Discussion open' THEN coalesce(room_responsible(c.id), '—')
              ELSE coalesce(u.short_name || ' (' || o.letter || ')', '—') END AS responsible,
         c.deadline, c.open_gaps, c.version, c.next_action_changed_at,
         (c.next_action IS NOT NULL AND now_demo() - c.next_action_changed_at > interval '24 hours') AS stalled
  FROM cases c
  LEFT JOIN users u ON u.id = c.responsible_user_id
  LEFT JOIN case_assignments a ON a.case_id = c.id AND a.user_id = c.responsible_user_id
  LEFT JOIN organizations o ON o.id = a.org_id;

-- The selected supplier learns that the discussion was closed without reading the buyer's case row.
CREATE OR REPLACE VIEW supplier_cases AS
  SELECT c.id AS case_id, c.created_at, bo.name AS buyer_name, bo.letter AS buyer_letter, bu.short_name AS buyer_person,
         (c.status = 'Closed') AS case_closed
    FROM cases c JOIN organizations bo ON bo.id = c.buyer_org_id JOIN users bu ON bu.id = c.created_by
   WHERE app_is_invited(c.id);
