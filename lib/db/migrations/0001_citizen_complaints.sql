-- Additive and rerunnable against the existing Drizzle schema-push baseline.
BEGIN;
CREATE TABLE IF NOT EXISTS complaints (
  id serial PRIMARY KEY,
  server_year integer NOT NULL DEFAULT extract(year from current_timestamp)::integer,
  complaint_code text NOT NULL UNIQUE GENERATED ALWAYS AS (
    'CMP-' || server_year::text || '-' ||
    CASE WHEN length(id::text) < 5 THEN lpad(id::text, 5, '0') ELSE id::text END
  ) STORED,
  pole_id integer NOT NULL REFERENCES light_poles(id),
  category text NOT NULL,
  priority text NOT NULL,
  remarks text NOT NULL,
  citizen_name text NOT NULL,
  mobile text NOT NULL,
  email text,
  citizen_latitude double precision,
  citizen_longitude double precision,
  status text NOT NULL DEFAULT 'Open',
  idempotency_key uuid NOT NULL UNIQUE,
  payload_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT complaints_category_valid CHECK (category IN ('Light Not Working','Light Flickering','Dim Light','Pole Damaged','Exposed Wiring','Pole Missing','Other')),
  CONSTRAINT complaints_priority_valid CHECK (priority IN ('Low','Medium','High','Emergency')),
  CONSTRAINT complaints_status_valid CHECK (status = 'Open'),
  CONSTRAINT complaints_fields_bounded CHECK (
    length(trim(remarks)) BETWEEN 1 AND 2000 AND length(trim(citizen_name)) BETWEEN 1 AND 120
    AND (email IS NULL OR length(email) BETWEEN 3 AND 254)
    AND mobile ~ '^([0-9]{10}|[+][1-9][0-9]{6,14})$' AND length(payload_hash) = 64
  ),
  CONSTRAINT complaints_gps_valid CHECK (
    (citizen_latitude IS NULL AND citizen_longitude IS NULL) OR
    (citizen_latitude IS NOT NULL AND citizen_longitude IS NOT NULL AND citizen_latitude BETWEEN -90 AND 90 AND citizen_longitude BETWEEN -180 AND 180)
  )
);
CREATE INDEX IF NOT EXISTS complaints_pole_idx ON complaints(pole_id);
CREATE INDEX IF NOT EXISTS complaints_created_idx ON complaints(created_at);
CREATE INDEX IF NOT EXISTS complaints_status_idx ON complaints(status);
CREATE TABLE IF NOT EXISTS complaint_attachments (
  id serial PRIMARY KEY,
  complaint_id integer NOT NULL UNIQUE REFERENCES complaints(id),
  storage_key text NOT NULL UNIQUE,
  content_type text NOT NULL,
  byte_size integer NOT NULL,
  width integer NOT NULL,
  height integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT complaint_attachment_type_valid CHECK (content_type IN ('image/jpeg','image/png','image/webp')),
  CONSTRAINT complaint_attachment_size_valid CHECK (byte_size BETWEEN 1 AND 5242880 AND width > 0 AND height > 0)
);
CREATE TABLE IF NOT EXISTS complaint_photo_staging (
  storage_key text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
