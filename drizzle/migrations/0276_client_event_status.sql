-- Client events: was this client invited to a firm event, and did they come?
--
-- One row per client and event. The event's key and label are copied from the firm's event list, so a renamed
-- or removed event keeps the history it was marked with.

CREATE TABLE IF NOT EXISTS client_event_status (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES tenants(id),
  investor_id     uuid NOT NULL REFERENCES investors(id) ON DELETE CASCADE,
  event_key       text NOT NULL,
  event_label     text NOT NULL,
  status          text NOT NULL CHECK (status IN ('invited_came', 'invited_not_came', 'not_invited')),
  set_by_user_id  uuid REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS client_event_status_uq
  ON client_event_status (tenant_id, investor_id, event_key);
CREATE INDEX IF NOT EXISTS client_event_status_investor_idx
  ON client_event_status (tenant_id, investor_id);

-- Tenant isolation — the canonical policy every tenant-scoped table gets
-- (see 0030_rls_backfill_all_tenant_tables.sql). npm run check:rls fails the
-- build if this is missing.
ALTER TABLE client_event_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_event_status FORCE  ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON client_event_status;
CREATE POLICY tenant_isolation ON client_event_status FOR ALL
  USING (tenant_id = app_tenant_id() OR app_is_platform_admin())
  WITH CHECK (tenant_id = app_tenant_id() OR app_is_platform_admin());
