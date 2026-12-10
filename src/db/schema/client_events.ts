import { index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { id, tenantId, timestamps } from "./_shared";
import { tenants } from "./tenants";
import { users } from "./users";
import { investors } from "./investors";

/**
 * Whether a client was invited to one of the firm's events, and if so whether they came.
 *
 * The event itself is one of the firm's own event list (master_values, type 'lead_event'); only its key and
 * label are copied here, so a renamed or removed event keeps the history it was marked with.
 */
export const CLIENT_EVENT_STATUSES = ["invited_came", "invited_not_came", "not_invited"] as const;
export type ClientEventStatus = (typeof CLIENT_EVENT_STATUSES)[number];

export const CLIENT_EVENT_STATUS_LABEL: Record<ClientEventStatus, string> = {
  invited_came: "Invited & came",
  invited_not_came: "Invited, not came",
  not_invited: "Not invited",
};

export const clientEventStatus = pgTable(
  "client_event_status",
  {
    id,
    tenantId: tenantId.references(() => tenants.id),
    investorId: uuid("investor_id")
      .notNull()
      .references(() => investors.id, { onDelete: "cascade" }),
    eventKey: text("event_key").notNull(),
    eventLabel: text("event_label").notNull(),
    status: text("status", { enum: CLIENT_EVENT_STATUSES }).notNull(),
    setByUserId: uuid("set_by_user_id").references(() => users.id),
    ...timestamps,
  },
  (t) => ({
    onePerEvent: uniqueIndex("client_event_status_uq").on(t.tenantId, t.investorId, t.eventKey),
    byInvestor: index("client_event_status_investor_idx").on(t.tenantId, t.investorId),
  })
);

export type ClientEventStatusRow = typeof clientEventStatus.$inferSelect;
