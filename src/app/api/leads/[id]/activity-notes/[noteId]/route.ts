import { handleApiError } from "@/lib/api/error-handler";
/**
 * PATCH  /api/leads/[id]/activity-notes/[noteId]  — reword your own note
 * DELETE /api/leads/[id]/activity-notes/[noteId]  — remove it
 *
 * Everyone who can open the lead can READ its notes; only the author can change or remove one (an owner can
 * too, so a note by someone who has left can still be cleaned up).
 */

import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { requireAny } from "@/lib/auth/rbac";
import { recordAudit, clientMetaFromHeaders } from "@/lib/audit";
import { activities } from "@/db/schema";
import { assertLeadNotesVisible } from "@/lib/leads/note-access";

export const dynamic = "force-dynamic";

const Patch = z.object({ note: z.string().trim().min(1).max(4000) });

async function loadOwnNote(tx: any, session: any, leadId: string, noteId: string) {
  await assertLeadNotesVisible(tx, session, leadId);
  const [note] = await tx
    .select()
    .from(activities)
    .where(
      and(
        eq(activities.id, noteId),
        eq(activities.tenantId, session.tenantId),
        eq(activities.subjectType, "lead"),
        eq(activities.subjectId, leadId),
        inArray(activities.kind, ["note", "call", "visit", "whatsapp", "email", "sms"])
      )
    )
    .limit(1);
  if (!note) return "not_found" as const;
  const isOwner = session.roles.includes("owner");
  if (!isOwner && note.ownerUserId !== session.userId) return "forbidden" as const;
  return note;
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; noteId: string }> }) {
  const { id, noteId } = await params;
  try {
    const session = await requireSession();
    requireAny(session.roles, ["lead.view.all", "lead.view.assigned"], session.permissions);
    const parse = Patch.safeParse(await req.json().catch(() => ({})));
    if (!parse.success) return NextResponse.json({ error: "a note cannot be empty" }, { status: 400 });
    const meta = clientMetaFromHeaders(req.headers);

    const outcome = await withTenant(session.tenantId, async (tx) => {
      const note = await loadOwnNote(tx, session, id, noteId);
      if (note === "not_found" || note === "forbidden") return note;
      await tx
        .update(activities)
        .set({ notes: parse.data.note, updatedAt: new Date() })
        .where(and(eq(activities.id, noteId), eq(activities.tenantId, session.tenantId)));
      await recordAudit(tx, {
        tenantId: session.tenantId,
        actorUserId: session.userId,
        action: "lead.note.update",
        entityType: "lead",
        entityId: id,
        before: { noteId, notes: note.notes },
        after: { noteId, notes: parse.data.note },
        ...meta,
      });
      return "ok" as const;
    });

    if (outcome === "not_found") return NextResponse.json({ error: "not found" }, { status: 404 });
    if (outcome === "forbidden") return NextResponse.json({ error: "you can only edit your own notes" }, { status: 403 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string; noteId: string }> }) {
  const { id, noteId } = await params;
  try {
    const session = await requireSession();
    requireAny(session.roles, ["lead.view.all", "lead.view.assigned"], session.permissions);
    const meta = clientMetaFromHeaders(req.headers);

    const outcome = await withTenant(session.tenantId, async (tx) => {
      const note = await loadOwnNote(tx, session, id, noteId);
      if (note === "not_found" || note === "forbidden") return note;
      await tx.delete(activities).where(and(eq(activities.id, noteId), eq(activities.tenantId, session.tenantId)));
      await recordAudit(tx, {
        tenantId: session.tenantId,
        actorUserId: session.userId,
        action: "lead.note.delete",
        entityType: "lead",
        entityId: id,
        before: { noteId, notes: note.notes },
        ...meta,
      });
      return "ok" as const;
    });

    if (outcome === "not_found") return NextResponse.json({ error: "not found" }, { status: 404 });
    if (outcome === "forbidden") return NextResponse.json({ error: "you can only delete your own notes" }, { status: 403 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return handleApiError(err);
  }
}
