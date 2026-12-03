CREATE TABLE visitor_presence (
  visitor_id uuid PRIMARY KEY,
  expires_at timestamptz NOT NULL
);

CREATE INDEX idx_visitor_presence_expires_at ON visitor_presence (expires_at);

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'minhlab_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON visitor_presence TO minhlab_app;
  END IF;
END $$;
