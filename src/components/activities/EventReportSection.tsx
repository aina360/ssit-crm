/**
 * Events on the Activity Log: the RM-wise counts. Clicking it (or an RM) opens the full report page with
 * each RM's clients. The rows arrive already cut to what this person may see.
 */

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { summariseByRm, type EventReportRow } from "@/lib/events/report";

const PAGE = "/dashboard/activities/events";

export function EventReportSection({ rows }: { rows: EventReportRow[] }) {
  if (rows.length === 0) return null;
  const summary = summariseByRm(rows);
  const th = "py-2 px-3 text-xs font-medium text-muted-foreground whitespace-nowrap";

  return (
    <section className="card-surface p-4 space-y-3" aria-label="Event invitations">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-sm font-semibold">
          <Link href={PAGE} className="hover:underline">Events — RM wise</Link>
        </h2>
        <Link href={PAGE} className="text-xs font-medium text-brand-cyan hover:underline inline-flex items-center gap-1">
          Open all RM and client data <ArrowRight className="size-3.5" />
        </Link>
      </div>
      <div className="table-scroll">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className={`${th} text-left`}>RM</th>
              <th className={`${th} text-right`}>Invited</th>
              <th className={`${th} text-right`}>Invited &amp; came</th>
              <th className={`${th} text-right`}>Invited, not came</th>
              <th className={`${th} text-right`}>Not invited</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {summary.map((s) => (
              <tr key={s.rmId ?? "none"} className="hover:bg-secondary/40">
                <td className="py-2 px-3 font-medium">
                  <Link href={s.rmId ? `${PAGE}?rm=${s.rmId}` : PAGE} className="block hover:underline">{s.rmName}</Link>
                </td>
                <td className="py-2 px-3 text-right tabular-nums">{s.invited}</td>
                <td className="py-2 px-3 text-right tabular-nums">{s.came}</td>
                <td className="py-2 px-3 text-right tabular-nums">{s.notCame}</td>
                <td className="py-2 px-3 text-right tabular-nums">{s.notInvited}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
