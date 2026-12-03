DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='minhlab_app') THEN
    GRANT DELETE ON categories TO minhlab_app;
  END IF;
END $$;
