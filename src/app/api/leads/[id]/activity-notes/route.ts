import { handleApiError } from "@/lib/api/error-handler";
/**
 * The running notes on a lead — the same log a client has.
 *
 *   GET  /api/leads/[id]/activity-notes  — every note on this lead, newest first
 *   POST /api/leads/[id]/activity-notes  — add one
 *
 * Stored as `activities` rows (subject_type 'lead', kind 'note'), the same table a client's notes and the
 * calls / visits logged on the lead live in, so they read as one history. Whoever can open the lead reads all
 * of them. (The older POST /api/leads/[id]/notes appends to the lead's follow-up text; this is separate.)
 */

import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { v4 as uuid } from "uuid";
import { withTenant } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { assertActiveLicense } from "@/lib/auth/license";
import { requireAny } from "@/lib/auth/rbac";
import { recordAudit, clientMetaFromHeaders } from "@/lib/audit";
import { activities, leads } from "@/db/schema";
import { assertLeadNotesVisible } from "@/lib/leads/note-access";

export const dynamic = "force-dynamic";

const Body = z
  .object({
    note: z.string().trim().max(4000).default(""),
    /** Files follow in a second request; a note may then have no text. */
    withFiles: z.boolean().optional(),
  })
  .refine((b) => b.note.length > 0 || b.withFiles === true, { message: "a note cannot be empty" });

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const session = await requireSession();
    const rows = await withTenant(session.tenantId, async (tx) => {
      await assertLeadNotesVisible(tx, session, id);
      const r = await tx.execute(sql`
        SELECT a.id, a.kind, a.subject, a.notes, a.occurred_at, a.owner_user_id, a.created_at, a.updated_at,
               u.name AS author_name,
               (SELECT COALESCE(json_agg(json_build_object('id', f.id, 'fileName', f.file_name, 'contentType', f.content_type, 'sizeBytes', f.size_bytes) ORDER BY f.created_at), '[]'::json)
                  FROM client_note_attachments f
                 WHERE f.activity_id = a.id AND f.deleted_at IS NULL) AS files
        FROM activities a
        LEFT JOIN users u ON u.id = a.owner_user_id
        WHERE a.tenant_id = ${session.tenantId}::uuid
          AND a.subject_type = 'lead'
          AND a.subject_id = ${id}::uuid
          -- A note typed here, and the notes of every call / visit / WhatsApp / email / SMS logged
          -- against the lead: what was written down belongs in the one running history.
          AND a.kind IN ('note', 'call', 'visit', 'whatsapp', 'email', 'sms')
          AND (a.kind = 'note' OR NULLIF(btrim(COALESCE(a.notes, '')), '') IS NOT NULL)
        ORDER BY a.occurred_at DESC
        LIMIT 300
      `);
      return r.rows;
    });
    return NextResponse.json({ notes: rows, userId: session.userId });
  } catch (err: any) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const session = await requireSession();
    await assertActiveLicense(session.tenantId, session.roles);
    const parse = Body.safeParse(await req.json().catch(() => ({})));
    if (!parse.success) {
      return NextResponse.json({ error: "a note cannot be empty", issues: parse.error.issues }, { status: 400 });
    }
    const meta = clientMetaFromHeaders(req.headers);
    const noteId = uuid();

    await withTenant(session.tenantId, async (tx) => {
      requireAny(session.roles, ["lead.view.all", "lead.view.assigned"], session.permissions);
      const lead = await assertLeadNotesVisible(tx, session, id);
      const now = new Date();
      await tx.insert(activities).values({
        id: noteId,
        tenantId: session.tenantId,
        branchId: session.branchId ?? null,
        subjectType: "lead",
        subjectId: id,
        // Denormalised so the row still reads correctly if the lead is renamed later.
        subjectName: lead.name ?? null,
        subjectPhone: lead.phone ?? null,
        kind: "note",
        notes: parse.data.note || null,
        occurredAt: now,
        ownerUserId: session.userId,
      });
      // A note is contact: keep the lead from going stale (same as the follow-up note).
      await tx.update(leads).set({ lastContactAt: now } as any).where(eq(leads.id, id));
      await recordAudit(tx, {
        tenantId: session.tenantId,
        actorUserId: session.userId,
        action: "lead.note.create",
        entityType: "lead",
        entityId: id,
        after: { noteId },
        ...meta,
      });
    });

    return NextResponse.json({ id: noteId }, { status: 201 });
  } catch (err: any) {
    return handleApiError(err);
  }
}
