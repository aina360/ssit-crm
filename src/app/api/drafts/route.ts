import { handleApiError } from "@/lib/api/error-handler";
/**
 * Drafts of the New task / Schedule meeting forms ("Save as draft").
 *
 *   GET  /api/drafts?kind=task|meeting  — the drafts the caller may see (own; all for the owner; the team's for a head)
 *   POST /api/drafts                    — save a draft: create one, or update the caller's own when `id` is given
 *
 * A draft is only the half-filled form. It is not a task or a meeting, so nothing is created, assigned or
 * notified until its owner submits the real form.
 */

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { requireAny } from "@/lib/auth/rbac";
import { FORM_DRAFT_KINDS, formDrafts } from "@/db/schema";
import { DRAFT_CAPS, listDrafts } from "@/lib/drafts/access";

export const dynamic = "force-dynamic";

/** Generous for a form, small enough that a draft can never be used to store files. */
const MAX_PAYLOAD_CHARS = 100_000;
/** Per person and kind: drafts are for finishing, not for hoarding. */
const MAX_DRAFTS_PER_PERSON = 100;

const Body = z.object({
  id: z.string().uuid().optional(),
  kind: z.enum(FORM_DRAFT_KINDS),
  title: z.string().trim().max(200).default(""),
  payload: z.record(z.string(), z.unknown()),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    const kind = req.nextUrl.searchParams.get("kind");
    if (kind !== "task" && kind !== "meeting") return NextResponse.json({ error: "kind must be task or meeting" }, { status: 400 });
    requireAny(session.roles, DRAFT_CAPS[kind], session.permissions);
    const drafts = await withTenant(session.tenantId, (tx) => listDrafts(tx, session, kind));
    return NextResponse.json({ drafts });
  } catch (err: any) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const parse = Body.safeParse(await req.json().catch(() => ({})));
    if (!parse.success) return NextResponse.json({ error: "invalid body", issues: parse.error.issues }, { status: 400 });
    const b = parse.data;
    requireAny(session.roles, DRAFT_CAPS[b.kind], session.permissions);
    if (JSON.stringify(b.payload).length > MAX_PAYLOAD_CHARS) {
      return NextResponse.json({ error: "this draft is too large to save" }, { status: 413 });
    }

    const out = await withTenant(session.tenantId, async (tx) => {
      if (b.id) {
        // Only the person who saved a draft may change it.
        const updated = await tx
          .update(formDrafts)
          .set({ title: b.title, payload: b.payload, updatedAt: new Date() })
          .where(
            and(
              eq(formDrafts.id, b.id),
              eq(formDrafts.tenantId, session.tenantId),
              eq(formDrafts.kind, b.kind),
              eq(formDrafts.ownerUserId, session.userId)
            )
          )
          .returning({ id: formDrafts.id });
        return updated[0] ? ({ id: updated[0].id } as const) : ("not_found" as const);
      }
      const mine = await tx
        .select({ id: formDrafts.id })
        .from(formDrafts)
        .where(and(eq(formDrafts.tenantId, session.tenantId), eq(formDrafts.kind, b.kind), eq(formDrafts.ownerUserId, session.userId)))
        .limit(MAX_DRAFTS_PER_PERSON);
      if (mine.length >= MAX_DRAFTS_PER_PERSON) return "too_many" as const;
      const created = await tx
        .insert(formDrafts)
        .values({ tenantId: session.tenantId, kind: b.kind, ownerUserId: session.userId, title: b.title, payload: b.payload })
        .returning({ id: formDrafts.id });
      return { id: created[0].id } as const;
    });

    if (out === "not_found") return NextResponse.json({ error: "draft not found" }, { status: 404 });
    if (out === "too_many") {
      return NextResponse.json({ error: `you already have ${MAX_DRAFTS_PER_PERSON} drafts — finish or delete some first` }, { status: 409 });
    }
    return NextResponse.json({ id: out.id }, { status: b.id ? 200 : 201 });
  } catch (err: any) {
    return handleApiError(err);
  }
}
