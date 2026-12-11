-- Lead events: was this lead invited to a firm event, and did they come?
--
-- Same marks a client has (0276_client_event_status.sql). One row per lead and event; the event's key and label
-- are copied from the firm's event list. When a lead is converted the marks are copied onto the client.

CREATE TABLE IF NOT EXISTS lead_event_status (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES tenants(id),
  lead_id         uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  event_key       text NOT NULL,
  event_label     text NOT NULL,
  status          text NOT NULL CHECK (status IN ('invited_came', 'invited_not_came', 'not_invited')),
  set_by_user_id  uuid REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS lead_event_status_uq
  ON lead_event_status (tenant_id, lead_id, event_key);
CREATE INDEX IF NOT EXISTS lead_event_status_lead_idx
  ON lead_event_status (tenant_id, lead_id);

-- Tenant isolation — the canonical policy every tenant-scoped table gets
-- (see 0030_rls_backfill_all_tenant_tables.sql). npm run check:rls fails the
-- build if this is missing.
ALTER TABLE lead_event_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_event_status FORCE  ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON lead_event_status;
CREATE POLICY tenant_isolation ON lead_event_status FOR ALL
  USING (tenant_id = app_tenant_id() OR app_is_platform_admin())
  WITH CHECK (tenant_id = app_tenant_id() OR app_is_platform_admin());
