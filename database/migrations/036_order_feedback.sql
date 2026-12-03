CREATE TABLE order_feedback (
  order_id uuid PRIMARY KEY REFERENCES orders(id),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text CHECK (char_length(comment) <= 1000),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'minhlab_app') THEN
    GRANT SELECT, INSERT, UPDATE ON order_feedback TO minhlab_app;
  END IF;
END $$;
