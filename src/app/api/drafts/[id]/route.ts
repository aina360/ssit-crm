import { handleApiError } from "@/lib/api/error-handler";
/**
 * One draft.
 *
 *   GET    /api/drafts/[id] — open your own draft to finish it (others' drafts are listed, never opened)
 *   DELETE /api/drafts/[id] — discard it (the person who saved it, or the firm owner)
 */

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { requireAny } from "@/lib/auth/rbac";
import { formDrafts } from "@/db/schema";
import { DRAFT_CAPS, canDeleteAnyDraft } from "@/lib/drafts/access";

export const dynamic = "force-dynamic";

const ALL_DRAFT_CAPS = [...DRAFT_CAPS.task, ...DRAFT_CAPS.meeting];

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const session = await requireSession();
    requireAny(session.roles, ALL_DRAFT_CAPS, session.permissions);
    const [draft] = await withTenant(session.tenantId, (tx) =>
      tx
        .select()
        .from(formDrafts)
        .where(and(eq(formDrafts.id, id), eq(formDrafts.tenantId, session.tenantId), eq(formDrafts.ownerUserId, session.userId)))
        .limit(1)
    );
    if (!draft) return NextResponse.json({ error: "draft not found" }, { status: 404 });
    return NextResponse.json({ draft });
  } catch (err: any) {
    return handleApiError(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const session = await requireSession();
    requireAny(session.roles, ALL_DRAFT_CAPS, session.permissions);
    const where = canDeleteAnyDraft(session)
      ? and(eq(formDrafts.id, id), eq(formDrafts.tenantId, session.tenantId))
      : and(eq(formDrafts.id, id), eq(formDrafts.tenantId, session.tenantId), eq(formDrafts.ownerUserId, session.userId));
    const gone = await withTenant(session.tenantId, (tx) => tx.delete(formDrafts).where(where).returning({ id: formDrafts.id }));
    if (!gone[0]) return NextResponse.json({ error: "draft not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return handleApiError(err);
  }
}
