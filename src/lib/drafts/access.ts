/**
 * Who sees which drafts, and the queries behind the Drafts lists.
 *
 *   - the person who saved a draft always sees it, and is the only one who can open it to finish it;
 *   - the firm owner sees everyone's;
 *   - a branch head sees their team's (the people inside their own data scope).
 *
 * Everyone else sees only their own.
 */

import { sql, type SQL } from "drizzle-orm";
import type { SessionUser } from "@/lib/auth/session";
import { usersInScopeSql } from "@/lib/auth/data-scope";
import { can, type Capability } from "@/lib/auth/rbac";
import type { FormDraftKind } from "@/db/schema";

/** Saving a draft needs the same right as submitting the form it holds. */
export const DRAFT_CAPS: Record<FormDraftKind, Capability[]> = {
  task: ["task.edit.all", "task.edit.assigned"],
  meeting: ["review_meeting.manage.all", "review_meeting.manage.assigned"],
};

export function canDraft(session: Pick<SessionUser, "roles" | "permissions">, kind: FormDraftKind): boolean {
  return DRAFT_CAPS[kind].some((c) => can(session.roles, c, session.permissions));
}

/** The firm owner may also delete anyone's draft. */
export function canDeleteAnyDraft(session: Pick<SessionUser, "roles">): boolean {
  return session.roles.includes("owner");
}

/** Visibility test for form_drafts aliased `d`. */
export async function draftVisibilitySql(tx: any, session: SessionUser): Promise<SQL> {
  if (session.roles.includes("owner")) return sql`TRUE`;
  const own = sql`d.owner_user_id = ${session.userId}::uuid`;
  if (session.roles.includes("branch_head")) {
    const inScope = await usersInScopeSql(tx, session, "du");
    return sql`(${own} OR EXISTS (SELECT 1 FROM users du WHERE du.id = d.owner_user_id AND ${inScope}))`;
  }
  return own;
}

export type DraftRow = {
  id: string;
  kind: FormDraftKind;
  title: string;
  owner_user_id: string;
  owner_name: string | null;
  updated_at: string;
  payload: Record<string, any>;
  /** Tasks only: the name of the person the draft task is for. */
  assignee_name: string | null;
};

/** Newest first. Capped: a Drafts list is for finishing things, not an archive. */
export async function listDrafts(tx: any, session: SessionUser, kind: FormDraftKind): Promise<DraftRow[]> {
  const visible = await draftVisibilitySql(tx, session);
  const r = await tx.execute(sql`
    SELECT d.id, d.kind, d.title, d.owner_user_id, ou.name AS owner_name, d.updated_at, d.payload,
           au.name AS assignee_name
    FROM form_drafts d
    LEFT JOIN users ou ON ou.id = d.owner_user_id
    LEFT JOIN users au ON au.id::text = d.payload #>> '{form,assigneeId}'
    WHERE d.tenant_id = ${session.tenantId}::uuid AND d.kind = ${kind} AND ${visible}
    ORDER BY d.updated_at DESC
    LIMIT 200
  `);
  return r.rows as DraftRow[];
}

export async function countDrafts(tx: any, session: SessionUser, kind: FormDraftKind): Promise<number> {
  const visible = await draftVisibilitySql(tx, session);
  const r = await tx.execute(sql`
    SELECT count(*)::int AS n FROM form_drafts d
    WHERE d.tenant_id = ${session.tenantId}::uuid AND d.kind = ${kind} AND ${visible}
  `);
  return Number((r.rows[0] as { n?: number } | undefined)?.n ?? 0);
}
