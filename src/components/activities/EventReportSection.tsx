/**
 * Events on the Activity Log: the RM-wise counts, then each client / lead with what was marked for them.
 * The rows arrive already cut to what this person may see.
 */

import Link from "next/link";
import { Check } from "lucide-react";
import { summariseByRm, type EventReportRow } from "@/lib/events/report";

const SHOWN = 200;

export function EventReportSection({ rows }: { rows: EventReportRow[] }) {
  if (rows.length === 0) return null;
  const summary = summariseByRm(rows);
  const tick = (on: boolean) => (on ? <Check className="size-3.5 inline text-emerald-600" aria-label="Yes" /> : <span className="text-muted-foreground">–</span>);
  const th = "py-2 px-3 text-xs font-medium text-muted-foreground whitespace-nowrap";

  return (
    <section className="card-surface p-4 space-y-3" aria-label="Event invitations">
      <h2 className="text-sm font-semibold">Events — RM wise</h2>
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
              <tr key={s.rmId ?? "none"}>
                <td className="py-2 px-3 font-medium">{s.rmName}</td>
                <td className="py-2 px-3 text-right tabular-nums">{s.invited}</td>
                <td className="py-2 px-3 text-right tabular-nums">{s.came}</td>
                <td className="py-2 px-3 text-right tabular-nums">{s.notCame}</td>
                <td className="py-2 px-3 text-right tabular-nums">{s.notInvited}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details>
        <summary className="cursor-pointer text-xs font-medium text-brand-cyan">Show clients ({rows.length})</summary>
        <div className="table-scroll max-h-[28rem] overflow-auto mt-2">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card">
              <tr className="border-b">
                <th className={`${th} text-left`}>Client name</th>
                <th className={`${th} text-left`}>Event</th>
                <th className={`${th} text-center`}>Invited</th>
                <th className={`${th} text-center`}>Invited &amp; came</th>
                <th className={`${th} text-center`}>Invited, not came</th>
                <th className={`${th} text-center`}>Not invited</th>
                <th className={`${th} text-left`}>RM</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.slice(0, SHOWN).map((r) => (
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
                  <td className="py-2 px-3 text-muted-foreground whitespace-nowrap">{r.rmName ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length > SHOWN && <p className="text-xs text-muted-foreground mt-2">Showing the latest {SHOWN}. The export has all of them.</p>}
      </details>
    </section>
  );
}
