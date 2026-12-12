/**
 * Events on the Activity Log: the RM-wise counts. Clicking it (or an RM) opens the full report page with
 * each RM's clients. The rows arrive already cut to what this person may see.
 */

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { summariseByRm, type EventReportRow } from "@/lib/events/report";
import { EventRmTable, EVENT_REPORT_PAGE } from "@/components/activities/EventRmTable";

export function EventReportSection({ rows }: { rows: EventReportRow[] }) {
  if (rows.length === 0) return null;

  return (
    <section className="card-surface p-4 space-y-3" aria-label="Event invitations">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-sm font-semibold">
          <Link href={EVENT_REPORT_PAGE} className="hover:underline">Events — RM wise</Link>
        </h2>
        <Link href={EVENT_REPORT_PAGE} className="text-xs font-medium text-brand-cyan hover:underline inline-flex items-center gap-1">
          Open all RM and client data <ArrowRight className="size-3.5" />
        </Link>
      </div>
      <div className="table-scroll">
        <EventRmTable summary={summariseByRm(rows)} />
      </div>
    </section>
  );
}
