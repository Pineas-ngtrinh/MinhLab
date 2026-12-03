DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'minhlab_app') THEN
    GRANT SELECT, INSERT, UPDATE ON addresses TO minhlab_app;
  END IF;
END $$;
