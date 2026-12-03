-- Prerequisite for the pole-status code already present in this repository.
-- Some schema-push development databases predate these nullable columns.
BEGIN;
ALTER TABLE light_poles ADD COLUMN IF NOT EXISTS status_change_reason text;
ALTER TABLE light_poles ADD COLUMN IF NOT EXISTS status_changed_at timestamptz;
COMMIT;
