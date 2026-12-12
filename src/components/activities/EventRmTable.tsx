/** The RM-wise counts: Invited, came, not came, not invited. An RM's name opens that RM on the report page. */

import Link from "next/link";
import type { EventRmSummary } from "@/lib/events/report";

export const EVENT_REPORT_PAGE = "/dashboard/activities/events";

export function EventRmTable({ summary, total }: { summary: EventRmSummary[]; total?: boolean }) {
  const th = "py-2 px-3 text-xs font-medium text-muted-foreground whitespace-nowrap";
  const num = "py-2 px-3 text-right tabular-nums";
  const sum = (k: "invited" | "came" | "notCame" | "notInvited") => summary.reduce((n, s) => n + s[k], 0);
  return (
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
              <Link href={s.rmId ? `${EVENT_REPORT_PAGE}?rm=${s.rmId}` : EVENT_REPORT_PAGE} className="block hover:underline">
                {s.rmName}
              </Link>
            </td>
            <td className={num}>{s.invited}</td>
            <td className={num}>{s.came}</td>
            <td className={num}>{s.notCame}</td>
            <td className={num}>{s.notInvited}</td>
          </tr>
        ))}
      </tbody>
      {total && summary.length > 1 && (
        <tfoot>
          <tr className="border-t font-semibold">
            <td className="py-2 px-3">Total</td>
            <td className={num}>{sum("invited")}</td>
            <td className={num}>{sum("came")}</td>
            <td className={num}>{sum("notCame")}</td>
            <td className={num}>{sum("notInvited")}</td>
          </tr>
        </tfoot>
      )}
    </table>
  );
}
