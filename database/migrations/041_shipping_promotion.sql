CREATE TABLE shipping_promotion (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  starts_on date,
  ends_on date,
  revision integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT enabled OR (starts_on IS NOT NULL AND ends_on IS NOT NULL)),
  CHECK (starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on)
);
INSERT INTO shipping_promotion(id) VALUES (true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'minhlab_app') THEN
    GRANT SELECT, UPDATE ON shipping_promotion TO minhlab_app;
  END IF;
END $$;
