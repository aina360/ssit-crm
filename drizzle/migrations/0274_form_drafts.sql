-- "Save as draft" for the New task and Schedule meeting forms.
--
-- A draft is the half-filled form kept as JSON; it is not a task or a meeting, so it stays out of every
-- task list, calendar, reminder and dashboard count. Deleted when its owner submits it for real.

CREATE TABLE IF NOT EXISTS form_drafts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenants(id),
  kind           text NOT NULL CHECK (kind IN ('task', 'meeting')),
  owner_user_id  uuid NOT NULL REFERENCES users(id),
  title          text NOT NULL DEFAULT '',
  payload        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS form_drafts_owner_idx
  ON form_drafts (tenant_id, kind, owner_user_id);

-- Tenant isolation — the canonical policy every tenant-scoped table gets
-- (see 0030_rls_backfill_all_tenant_tables.sql). npm run check:rls fails the
-- build if this is missing.
ALTER TABLE form_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE form_drafts FORCE  ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON form_drafts;
CREATE POLICY tenant_isolation ON form_drafts FOR ALL
  USING (tenant_id = app_tenant_id() OR app_is_platform_admin())
  WITH CHECK (tenant_id = app_tenant_id() OR app_is_platform_admin());
