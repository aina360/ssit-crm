import { handleApiError } from "@/lib/api/error-handler";
/**
 * A lead's events — was the lead invited to the firm's event, and did they come?
 *
 *   GET /api/leads/[id]/events — the firm's event list, and what this lead is marked with
 *   PUT /api/leads/[id]/events — mark the lead for one event, or clear the mark (status: null)
 *   POST /api/leads/[id]/events — add a new event to the firm's list ({ label }); adding one that exists is a no-op
 *
 * The events are the firm's own list (the one lead events use). Whoever may open the lead may read this;
 * changing it needs the right to work the lead (the lead's owner, or a lead-edit capability).
 */

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { requireAny } from "@/lib/auth/rbac";
import { assertActiveLicense } from "@/lib/auth/license";
import { loadEditableLead } from "@/lib/leads/access";
import { assertLeadNotesVisible } from "@/lib/leads/note-access";
import { ensureLeadEvent, listLeadEvents } from "@/lib/leads/events";
import { recordAudit, clientMetaFromHeaders } from "@/lib/audit";
import { CLIENT_EVENT_STATUSES, leadEventStatus } from "@/db/schema";

export const dynamic = "force-dynamic";

const Body = z.object({
  eventKey: z.string().min(1).max(120),
  /** null clears the mark. */
  status: z.enum(CLIENT_EVENT_STATUSES).nullable(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const session = await requireSession();
    const out = await withTenant(session.tenantId, async (tx) => {
      await assertLeadNotesVisible(tx, session, id);
      const events = await listLeadEvents(tx, session.tenantId);
      const statuses = await tx
        .select({ eventKey: leadEventStatus.eventKey, eventLabel: leadEventStatus.eventLabel, status: leadEventStatus.status })
        .from(leadEventStatus)
        .where(and(eq(leadEventStatus.tenantId, session.tenantId), eq(leadEventStatus.leadId, id)))
        .orderBy(leadEventStatus.eventLabel);
      return { events, statuses };
    });
    return NextResponse.json(out);
  } catch (err: any) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const session = await requireSession();
    requireAny(session.roles, ["lead.view.all", "lead.view.assigned"], session.permissions);
    await assertActiveLicense(session.tenantId, session.roles);
    const parse = z.object({ label: z.string().trim().min(2).max(120) }).safeParse(await req.json().catch(() => ({})));
    if (!parse.success) return NextResponse.json({ error: "an event name is required (2 to 120 characters)" }, { status: 400 });
    const event = await withTenant(session.tenantId, async (tx) => {
      await loadEditableLead(tx, session, id);
      return ensureLeadEvent(tx, session.tenantId, parse.data.label);
    });
    return NextResponse.json({ event }, { status: 201 });
  } catch (err: any) {
    return handleApiError(err);
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const session = await requireSession();
    requireAny(session.roles, ["lead.view.all", "lead.view.assigned"], session.permissions);
    await assertActiveLicense(session.tenantId, session.roles);
    const parse = Body.safeParse(await req.json().catch(() => ({})));
    if (!parse.success) return NextResponse.json({ error: "invalid body", issues: parse.error.issues }, { status: 400 });
    const b = parse.data;

    const result = await withTenant(session.tenantId, async (tx) => {
      // Who may work this lead (owner, or a lead-edit capability) inside the data wall.
      await loadEditableLead(tx, session, id);
      // Only the firm's own events can be picked; the stored label is the list's spelling.
      const event = (await listLeadEvents(tx, session.tenantId)).find((e) => e.key === b.eventKey);
      if (!event) throw Object.assign(new Error("that event is not in the firm's event list"), { status: 400 });

      if (b.status === null) {
        await tx
          .delete(leadEventStatus)
          .where(and(eq(leadEventStatus.tenantId, session.tenantId), eq(leadEventStatus.leadId, id), eq(leadEventStatus.eventKey, event.key)));
      } else {
        await tx
          .insert(leadEventStatus)
          .values({
            tenantId: session.tenantId,
            leadId: id,
            eventKey: event.key,
            eventLabel: event.label,
            status: b.status,
            setByUserId: session.userId,
          })
          .onConflictDoUpdate({
            target: [leadEventStatus.tenantId, leadEventStatus.leadId, leadEventStatus.eventKey],
            set: { status: b.status, eventLabel: event.label, setByUserId: session.userId, updatedAt: new Date() },
          });
      }
      await recordAudit(tx, {
        tenantId: session.tenantId,
        actorUserId: session.userId,
        action: "lead.event_status",
        entityType: "lead",
        entityId: id,
        after: { eventKey: event.key, eventLabel: event.label, status: b.status } as any,
        ...clientMetaFromHeaders(req.headers),
      });
      return { eventKey: event.key, eventLabel: event.label, status: b.status };
    });
    return NextResponse.json(result);
  } catch (err: any) {
    return handleApiError(err);
  }
}
