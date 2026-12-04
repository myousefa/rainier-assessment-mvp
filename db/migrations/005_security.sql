-- Row-level security and the read-only query role (docs/data-model.md §5.5).

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['firms','funds','legal_entities','assets','holdings','valuations','people',
                           'person_relationships','watches'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I
                      USING (organization_id = current_setting(''app.org_id'')::uuid)
                      WITH CHECK (organization_id = current_setting(''app.org_id'')::uuid)', t);
  END LOOP;
END $$;
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON organizations USING (id = current_setting('app.org_id')::uuid);

-- Query path: read-only role that doesn't own the tables (no BYPASSRLS)
CREATE ROLE rainier_query NOLOGIN;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO rainier_query;
