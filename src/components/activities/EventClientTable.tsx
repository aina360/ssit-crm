/** One row per client / lead per event, ticked under what was marked: Invited, came, not came, not invited. */

import Link from "next/link";
import { Check } from "lucide-react";
import type { EventReportRow } from "@/lib/events/report";

const th = "py-2 px-3 text-xs font-medium text-muted-foreground whitespace-nowrap";
const tick = (on: boolean) => (on ? <Check className="size-3.5 inline text-emerald-600" aria-label="Yes" /> : <span className="text-muted-foreground">–</span>);

export function EventClientTable({ rows }: { rows: EventReportRow[] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b">
          <th className={`${th} text-left`}>Client name</th>
          <th className={`${th} text-left`}>Event</th>
          <th className={`${th} text-center`}>Invited</th>
          <th className={`${th} text-center`}>Invited &amp; came</th>
          <th className={`${th} text-center`}>Invited, not came</th>
          <th className={`${th} text-center`}>Not invited</th>
          <th className={`${th} text-left`}>Marked by</th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {rows.map((r) => (
          <tr key={`${r.subjectType}-${r.subjectId}-${r.eventKey}`}>
            <td className="py-2 px-3">
              <Link href={`/dashboard/${r.subjectType === "lead" ? "leads" : "investors"}/${r.subjectId}`} className="font-medium hover:underline">
                {r.name}
              </Link>
              {r.subjectType === "lead" && <span className="ml-1.5 text-[10px] text-muted-foreground">Lead</span>}
            </td>
            <td className="py-2 px-3">{r.eventLabel}</td>
            <td className="py-2 px-3 text-center">{tick(r.status !== "not_invited")}</td>
            <td className="py-2 px-3 text-center">{tick(r.status === "invited_came")}</td>
            <td className="py-2 px-3 text-center">{tick(r.status === "invited_not_came")}</td>
            <td className="py-2 px-3 text-center">{tick(r.status === "not_invited")}</td>
            <td className="py-2 px-3 text-muted-foreground whitespace-nowrap">{r.markedByName ?? "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
