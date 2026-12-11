import { handleApiError } from "@/lib/api/error-handler";
/**
 * A client's events — was the client invited to the firm's event, and did they come?
 *
 *   GET /api/investors/[id]/events — the firm's event list, and what this client is marked with
 *   PUT /api/investors/[id]/events — mark the client for one event, or clear the mark (status: null)
 *   POST /api/investors/[id]/events — add a new event to the firm's list ({ label }); adding one that exists is a no-op
 *
 * The events are the firm's own list (the one lead events use). Whoever may open the client may read
 * this; changing it needs the right to edit clients.
 */

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { requireAny } from "@/lib/auth/rbac";
import { assertActiveLicense } from "@/lib/auth/license";
import { assertCanViewClient } from "@/lib/investors/access";
import { ensureLeadEvent, listLeadEvents } from "@/lib/leads/events";
import { recordAudit, clientMetaFromHeaders } from "@/lib/audit";
import { CLIENT_EVENT_STATUSES, clientEventStatus, investors } from "@/db/schema";

export const dynamic = "force-dynamic";

const Body = z.object({
  eventKey: z.string().min(1).max(120),
  /** null clears the mark. */
  status: z.enum(CLIENT_EVENT_STATUSES).nullable(),
});

async function loadClient(tx: any, session: any, id: string) {
  const [inv] = await tx
    .select({ id: investors.id, rmId: investors.rmId, serviceRmId: investors.serviceRmId })
    .from(investors)
    .where(and(eq(investors.id, id), eq(investors.tenantId, session.tenantId)))
    .limit(1);
  if (!inv) throw Object.assign(new Error("client not found"), { status: 404 });
  await assertCanViewClient(tx, session, inv);
  return inv;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const session = await requireSession();
    const out = await withTenant(session.tenantId, async (tx) => {
      await loadClient(tx, session, id);
      const events = await listLeadEvents(tx, session.tenantId);
      const statuses = await tx
        .select({ eventKey: clientEventStatus.eventKey, eventLabel: clientEventStatus.eventLabel, status: clientEventStatus.status })
        .from(clientEventStatus)
        .where(and(eq(clientEventStatus.tenantId, session.tenantId), eq(clientEventStatus.investorId, id)))
        .orderBy(clientEventStatus.eventLabel);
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
    requireAny(session.roles, ["investor.edit.all", "investor.edit.assigned"], session.permissions);
    await assertActiveLicense(session.tenantId, session.roles);
    const parse = z.object({ label: z.string().trim().min(2).max(120) }).safeParse(await req.json().catch(() => ({})));
    if (!parse.success) return NextResponse.json({ error: "an event name is required (2 to 120 characters)" }, { status: 400 });
    const event = await withTenant(session.tenantId, async (tx) => {
      await loadClient(tx, session, id);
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
    requireAny(session.roles, ["investor.edit.all", "investor.edit.assigned"], session.permissions);
    await assertActiveLicense(session.tenantId, session.roles);
    const parse = Body.safeParse(await req.json().catch(() => ({})));
    if (!parse.success) return NextResponse.json({ error: "invalid body", issues: parse.error.issues }, { status: 400 });
    const b = parse.data;

    const result = await withTenant(session.tenantId, async (tx) => {
      await loadClient(tx, session, id);
      // Only the firm's own events can be picked; the stored label is the list's spelling.
      const event = (await listLeadEvents(tx, session.tenantId)).find((e) => e.key === b.eventKey);
      if (!event) throw Object.assign(new Error("that event is not in the firm's event list"), { status: 400 });

      if (b.status === null) {
        await tx
          .delete(clientEventStatus)
          .where(and(eq(clientEventStatus.tenantId, session.tenantId), eq(clientEventStatus.investorId, id), eq(clientEventStatus.eventKey, event.key)));
      } else {
        await tx
          .insert(clientEventStatus)
          .values({
            tenantId: session.tenantId,
            investorId: id,
            eventKey: event.key,
            eventLabel: event.label,
            status: b.status,
            setByUserId: session.userId,
          })
          .onConflictDoUpdate({
            target: [clientEventStatus.tenantId, clientEventStatus.investorId, clientEventStatus.eventKey],
            set: { status: b.status, eventLabel: event.label, setByUserId: session.userId, updatedAt: new Date() },
          });
      }
      await recordAudit(tx, {
        tenantId: session.tenantId,
        actorUserId: session.userId,
        action: "investor.event_status",
        entityType: "investor",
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
