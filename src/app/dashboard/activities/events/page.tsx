/**
 * Event report: every RM with their clients and leads, and what was marked for each event.
 * Download the whole report, or one RM's, as Excel.
 *
 * Who sees what is decided by loadEventReport: an RM their own, a branch head their branch, the owner all.
 */

import Link from "next/link";
import { ArrowLeft, CalendarDays, Download } from "lucide-react";
import { withTenant } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { loadEventReport, summariseByRm, type EventReportRow } from "@/lib/events/report";
import { listLeadEvents } from "@/lib/leads/events";
import { CompactFilterBar } from "@/components/common/CompactFilterBar";
import { dateRangeFilter } from "@/lib/filters/date-range";
import { EventClientTable } from "@/components/activities/EventClientTable";
import { EventRmTable } from "@/components/activities/EventRmTable";
import { canPickScope, loadScopeUnits } from "@/lib/scope/view-filter";

export const dynamic = "force-dynamic";

/** Rows drawn per RM; the download always has all of them. */
const PER_RM = 500;

export default async function EventReportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireSession();
  const sp = await searchParams;
  const rm = (sp.rm ?? "").trim();

  const data = await withTenant(
    session.tenantId,
    async (tx) => ({
      // Loaded without the RM pick, so the RM list in the filter stays complete once one is chosen.
      all: await loadEventReport(tx, session, { sp: { ...sp, rm: undefined } }),
      events: await listLeadEvents(tx, session.tenantId),
      units: canPickScope(session) ? (await loadScopeUnits(tx, session)).units : [],
    }),
    { userId: session.userId, branchId: session.branchId, roles: session.roles }
  );

  const rmOptions = summariseByRm(data.all).filter((s) => s.rmId).map((s) => ({ value: s.rmId as string, label: s.rmName }));
  const rows = rm ? data.all.filter((r) => r.rmId === rm) : data.all;
  const summary = summariseByRm(rows);
  const byRm = new Map<string, EventReportRow[]>();
  for (const r of rows) {
    const key = r.rmId ?? "none";
    byRm.set(key, [...(byRm.get(key) ?? []), r]);
  }

  const download = (rmId?: string | null) => {
    const p = new URLSearchParams();
    for (const k of ["event", "unit", "created_from", "created_to"]) if (sp[k]) p.set(k, sp[k] as string);
    const pick = rmId ?? rm;
    if (pick) p.set("rm", pick);
    return `/api/activities/export-events?${p.toString()}`;
  };
  const button = "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground hover:bg-secondary";

  return (
    <div className="space-y-4 max-w-7xl">
      <Link href="/dashboard/activities" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to Activity Log
      </Link>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <CalendarDays className="size-6 text-brand-cyan" /> Event report
        </h1>
        {rows.length > 0 && (
          <a href={download()} download className="btn-primary text-xs inline-flex items-center gap-1.5">
            <Download className="size-3.5" /> Export data
          </a>
        )}
      </div>

      <CompactFilterBar
        totalCount={rows.length}
        filters={[
          { type: "select", key: "event", label: "Event", options: data.events.map((e) => ({ value: e.key, label: e.label })) },
          ...(data.units.length > 0 ? [{ type: "select" as const, key: "unit", label: "Department", options: data.units.map((u) => ({ value: u.value, label: u.label })) }] : []),
          ...(rmOptions.length > 1 || rm ? [{ type: "select" as const, key: "rm", label: "RM", options: rmOptions }] : []),
          dateRangeFilter("created", "Marked on"),
        ]}
      />

      {rows.length === 0 ? (
        <div className="card-surface p-12 text-center text-sm text-muted-foreground">
          Nothing marked for these filters yet. Use the <strong>Events</strong> button on a client or lead.
        </div>
      ) : (
        <>
        <section className="card-surface p-4 space-y-3" aria-label="RM wise">
          <h2 className="text-sm font-semibold">Events — RM wise</h2>
          <div className="table-scroll">
            <EventRmTable summary={summary} total />
          </div>
        </section>
        {summary.map((s) => {
          const mine = byRm.get(s.rmId ?? "none") ?? [];
          return (
            <section key={s.rmId ?? "none"} className="card-surface p-4 space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="font-semibold">{s.rmName}</h2>
                  <p className="text-xs text-muted-foreground">
                    Invited {s.invited} · came {s.came} · not came {s.notCame} · not invited {s.notInvited}
                  </p>
                </div>
                {s.rmId && (
                  <a href={download(s.rmId)} download className={button}>
                    <Download className="size-3.5" /> Download
                  </a>
                )}
              </div>
              <details open={summary.length === 1 || undefined}>
                <summary className="cursor-pointer text-xs font-medium text-brand-cyan">Clients ({mine.length})</summary>
                <div className="table-scroll max-h-[32rem] overflow-auto mt-2">
                  <EventClientTable rows={mine.slice(0, PER_RM)} />
                </div>
                {mine.length > PER_RM && <p className="text-xs text-muted-foreground mt-2">Showing the latest {PER_RM}. The download has all of them.</p>}
              </details>
            </section>
          );
        })}
        </>
      )}
    </div>
  );
}
