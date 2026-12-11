/**
 * The event labels on a lead's page: one chip per event the lead has been marked for.
 * Loads its own rows, so the lead page only has to place it.
 */

import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { leadEventStatus } from "@/db/schema";
import { EventChip, type ClientEventMark } from "@/components/investors/ClientEvents";

export async function LeadEventChips({ tenantId, leadId }: { tenantId: string; leadId: string }) {
  const marks = (await withTenant(tenantId, (tx) =>
    tx
      .select({ eventKey: leadEventStatus.eventKey, eventLabel: leadEventStatus.eventLabel, status: leadEventStatus.status })
      .from(leadEventStatus)
      .where(and(eq(leadEventStatus.tenantId, tenantId), eq(leadEventStatus.leadId, leadId)))
      .orderBy(leadEventStatus.eventLabel)
  )) as ClientEventMark[];
  if (marks.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-2" aria-label="Events">
      {marks.map((m) => (
        <EventChip key={m.eventKey} mark={m} />
      ))}
    </div>
  );
}
