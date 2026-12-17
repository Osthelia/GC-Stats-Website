-- A team or player that plays a match becomes active again (the counterpart of the
-- deactivate-inactive-entities job). Done in the database so every way of completing a
-- match is covered. Only the transition to 'completed' counts, so editing an old result
-- does not undo a manual deactivation. Forfeits and matches older than a year are ignored.
CREATE OR REPLACE FUNCTION "gcs_reactivate_on_match_trigger"() RETURNS trigger AS $$
DECLARE
  p text := TG_ARGV[0];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'completed' THEN
      RETURN NULL;
    END IF;
  END IF;
  IF NEW.status <> 'completed' OR NEW.is_forfeit OR NEW.scheduled_at IS NULL OR NEW.scheduled_at < now() - interval '12 months' THEN
    RETURN NULL;
  END IF;
  EXECUTE format(
    'UPDATE %I SET is_active = true WHERE NOT is_active AND id IN (SELECT team_id FROM %I WHERE id IN ($1, $2))',
    p || '_teams', p || '_entrants'
  ) USING NEW.entrant_a_id, NEW.entrant_b_id;
  EXECUTE format(
    'UPDATE %I SET is_active = true WHERE NOT is_active AND person_id IN (SELECT person_id FROM %I WHERE entrant_id IN ($1, $2))',
    p || '_person_profiles', p || '_entrant_members'
  ) USING NEW.entrant_a_id, NEW.entrant_b_id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "val_matches_reactivate" AFTER INSERT OR UPDATE OF "status" ON "val_matches" FOR EACH ROW EXECUTE FUNCTION "gcs_reactivate_on_match_trigger"('val');--> statement-breakpoint
CREATE TRIGGER "lol_matches_reactivate" AFTER INSERT OR UPDATE OF "status" ON "lol_matches" FOR EACH ROW EXECUTE FUNCTION "gcs_reactivate_on_match_trigger"('lol');
