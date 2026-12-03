-- Additive, transactional and rerunnable. Apply explicitly, never by schema push.
BEGIN;
ALTER TABLE complaints DROP CONSTRAINT IF EXISTS complaints_status_valid;
ALTER TABLE complaints ADD CONSTRAINT complaints_status_valid CHECK (status IN ('Open','In Progress','Resolved'));
ALTER TABLE complaints ADD COLUMN IF NOT EXISTS assigned_team text;
ALTER TABLE complaints ADD COLUMN IF NOT EXISTS resolved_at timestamptz;
ALTER TABLE complaints ADD COLUMN IF NOT EXISTS resolved_by integer REFERENCES administrators(id);
ALTER TABLE complaints ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE complaints DROP CONSTRAINT IF EXISTS complaints_management_bounded;
ALTER TABLE complaints ADD CONSTRAINT complaints_management_bounded CHECK
  (version > 0 AND (assigned_team IS NULL OR length(trim(assigned_team)) BETWEEN 1 AND 120));
ALTER TABLE complaints DROP CONSTRAINT IF EXISTS complaints_resolution_valid;
ALTER TABLE complaints ADD CONSTRAINT complaints_resolution_valid CHECK
  ((status = 'Resolved' AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL)
   OR (status <> 'Resolved' AND resolved_at IS NULL AND resolved_by IS NULL));
CREATE INDEX IF NOT EXISTS complaints_management_date_idx ON complaints(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS complaints_priority_idx ON complaints(priority);
CREATE TABLE IF NOT EXISTS complaint_history (
  id serial PRIMARY KEY,
  complaint_id integer NOT NULL REFERENCES complaints(id),
  type text NOT NULL CHECK (type IN ('submission','status','priority','assignment')),
  old_value text,
  new_value text,
  remarks text,
  actor_type text NOT NULL,
  actor_id integer REFERENCES administrators(id),
  actor_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT complaint_history_actor_valid CHECK
    ((actor_type = 'administrator' AND actor_id IS NOT NULL) OR (actor_type IN ('citizen','system') AND actor_id IS NULL)),
  CONSTRAINT complaint_history_bounded CHECK
    (length(trim(actor_name)) BETWEEN 1 AND 254 AND (remarks IS NULL OR length(trim(remarks)) BETWEEN 1 AND 2000)
     AND (old_value IS NULL OR length(old_value) <= 120) AND (new_value IS NULL OR length(new_value) <= 120))
);
CREATE INDEX IF NOT EXISTS complaint_history_chronological_idx ON complaint_history(complaint_id,created_at,id);
CREATE UNIQUE INDEX IF NOT EXISTS complaint_history_submission_idx ON complaint_history(complaint_id) WHERE type = 'submission';
INSERT INTO complaint_history(complaint_id,type,new_value,actor_type,actor_name,created_at,remarks)
SELECT c.id,'submission','Open','system','System (submission backfill)',c.created_at,
  'Submission recorded from original creation time.'
FROM complaints c WHERE NOT EXISTS (
  SELECT 1 FROM complaint_history h WHERE h.complaint_id = c.id AND h.type = 'submission'
);
-- Block accidental replacement/deletion through application SQL. No cascading
-- deletion: complaint/pole archival must preserve every audit record.
CREATE OR REPLACE FUNCTION prevent_complaint_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Complaint history is append-only'; END;
$$;
DROP TRIGGER IF EXISTS complaint_history_append_only ON complaint_history;
CREATE TRIGGER complaint_history_append_only BEFORE UPDATE OR DELETE ON complaint_history
FOR EACH ROW EXECUTE FUNCTION prevent_complaint_history_change();
COMMIT;
