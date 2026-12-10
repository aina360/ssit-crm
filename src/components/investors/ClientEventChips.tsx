/**
 * The event labels on a client's page: one chip per event the client has been marked for.
 * Loads its own rows, so the client page only has to place it.
 */

import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { clientEventStatus } from "@/db/schema";
import { EventChip, type ClientEventMark } from "@/components/investors/ClientEvents";

export async function ClientEventChips({ tenantId, investorId }: { tenantId: string; investorId: string }) {
  const marks = (await withTenant(tenantId, (tx) =>
    tx
      .select({ eventKey: clientEventStatus.eventKey, eventLabel: clientEventStatus.eventLabel, status: clientEventStatus.status })
      .from(clientEventStatus)
      .where(and(eq(clientEventStatus.tenantId, tenantId), eq(clientEventStatus.investorId, investorId)))
      .orderBy(clientEventStatus.eventLabel)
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
