import { index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { id, tenantId, timestamps } from "./_shared";
import { tenants } from "./tenants";
import { users } from "./users";

/**
 * "Save as draft" for the New task and Schedule meeting forms.
 *
 * A draft is NOT a task or a meeting: it is the half-filled form, kept as JSON until its owner opens it
 * again and submits it for real (the draft is deleted then). Keeping it in its own table means it can
 * never show up in a task list, a calendar, a reminder, a dashboard count or a notification.
 */
export const FORM_DRAFT_KINDS = ["task", "meeting"] as const;
export type FormDraftKind = (typeof FORM_DRAFT_KINDS)[number];

export const formDrafts = pgTable(
  "form_drafts",
  {
    id,
    tenantId: tenantId.references(() => tenants.id),
    kind: text("kind", { enum: FORM_DRAFT_KINDS }).notNull(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id),
    /** What the list shows. Taken from the form (title / subject) when the draft is saved. */
    title: text("title").notNull().default(""),
    /** The form's state. Files are not kept: they are picked again when the draft is submitted. */
    payload: jsonb("payload").notNull().default({}),
    ...timestamps,
  },
  (t) => ({
    ownerIdx: index("form_drafts_owner_idx").on(t.tenantId, t.kind, t.ownerUserId),
  })
);

export type FormDraft = typeof formDrafts.$inferSelect;
