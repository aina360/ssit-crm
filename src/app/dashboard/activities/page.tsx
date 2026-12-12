import { sql } from "drizzle-orm";
import { Phone, MapPin, StickyNote, Activity as ActivityIcon } from "lucide-react";
import { withTenant } from "@/db/client";
import { dataScopeSqlFor } from "@/lib/auth/data-scope";
import { requireSession } from "@/lib/auth/session";
import { resolveMeetingScope } from "@/lib/auth/data-scope";
import { loadMeetingRmOptions } from "@/lib/meetings/export-options";
import { ExportMeetingsButton } from "@/components/review-meetings/ExportMeetingsButton";
import { ExportActivitiesButton } from "@/components/activities/ExportActivitiesButton";
import { ExportEventReportButton } from "@/components/activities/ExportEventReportButton";
import { EventReportSection } from "@/components/activities/EventReportSection";
import { loadEventReport } from "@/lib/events/report";
import { listLeadEvents } from "@/lib/leads/events";
import { can } from "@/lib/auth/rbac";
import { CompactFilterBar } from "@/components/common/CompactFilterBar";
import { CustomViews } from "@/components/common/CustomViews";
import { ActivityLogTable } from "@/components/activities/ActivityLogTable";
import { LogActivityButton } from "@/components/activities/ActivityLogger";
import { dateRangeCond, dateRangeFilter } from "@/lib/filters/date-range";
import { ScopeFilterBar } from "@/components/common/ScopeFilterBar";
import { ScopeBreakdownCards } from "@/components/common/ScopeBreakdownCards";
import { parseScope, scopeFilterSql, loadScopeUnits, loadScopeMembers, loadScopeBreakdown, canPickScope } from "@/lib/scope/view-filter";

export const dynamic = "force-dynamic";

const KIND_OPTS = [
  { value: "call", label: "Calls" }, { value: "visit", label: "Visits" }, { value: "note", label: "Notes" },
  { value: "whatsapp", label: "WhatsApp" }, { value: "email", label: "Email" }, { value: "sms", label: "SMS" },
];
export default async function ActivitiesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireSession();
  const firmWide = can(session.roles, "dashboard.view.owner", (session as any).permissions);
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const kind = (sp.kind ?? "").split(",").filter(Boolean);
  // A branch head sees their own and their team's; the data wall below keeps it to their sub-branch / branch.
  const seesTeam = firmWide || session.roles.includes("branch_head");
  const mine = sp.mine === "1" || !seesTeam;
  const scopeSel = parseScope(sp);
  const showScopePicker = canPickScope(session);

  const data = await withTenant(
    session.tenantId,
    async (tx) => {
      const activityScope = await dataScopeSqlFor(tx, session, {
        branch: "a.branch_id",
        owner: "a.owner_user_id",
      });
      const conds: any[] = [sql`a.tenant_id = ${session.tenantId}::uuid`, activityScope];
      if (q) conds.push(sql`(a.subject_name ILIKE ${`%${q}%`} OR a.subject ILIKE ${`%${q}%`} OR a.notes ILIKE ${`%${q}%`})`);
      if (kind.length) conds.push(sql`a.kind IN (${sql.join(kind.map((k) => sql`${k}`), sql`, `)})`);
      if (mine) conds.push(sql`a.owner_user_id = ${session.userId}::uuid`);
      // Sub-branch / RM view filter, layered on the wall above (never past it).
      conds.push(scopeFilterSql(scopeSel, session.tenantId, "a.owner_user_id"));
      const dr = dateRangeCond(sp, "created", "a.occurred_at");
      if (dr) conds.push(dr);
      const whereSql = sql`WHERE ${sql.join(conds, sql` AND `)}`;

      const rows = await tx.execute(sql`
        SELECT a.id, a.subject_type, a.subject_id, a.subject_name, a.subject_phone,
               a.kind, a.direction, a.status, a.subject, a.notes, a.occurred_at,
               a.duration_sec, a.location_label, a.next_followup_at, u.name AS owner_name
        FROM activities a LEFT JOIN users u ON u.id = a.owner_user_id
        ${whereSql}
        ORDER BY a.occurred_at DESC
        LIMIT 300
      `);

      const bareScope = await dataScopeSqlFor(tx, session, {
        branch: "branch_id",
        owner: "owner_user_id",
      });
      const mineSql = mine
        ? sql` AND owner_user_id = ${session.userId}::uuid AND ${bareScope}`
        : sql` AND ${bareScope}`;
      const stats = await tx.execute(sql`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE kind = 'call' AND occurred_at::date = current_date)::int AS calls_today,
          COUNT(*) FILTER (WHERE kind = 'visit' AND occurred_at >= current_date - 6)::int AS visits_week,
          COUNT(*) FILTER (WHERE next_followup_at IS NOT NULL AND next_followup_at::date <= current_date)::int AS followups_due
        FROM activities WHERE tenant_id = ${session.tenantId}::uuid ${mineSql}
      `);
      const { units: scopeUnits } = showScopePicker ? await loadScopeUnits(tx, session) : { units: [] };
      const scopeMembers = showScopePicker ? await loadScopeMembers(tx, session, scopeSel) : [];
      const breakdown = showScopePicker
        ? await loadScopeBreakdown(tx, {
            from: sql`activities a`,
            owner: "a.owner_user_id",
            where: sql`${sql.join(conds, sql` AND `)}`,
          })
        : { byDesk: [], byRm: [] };
      // Meeting export: the same dialog as on Meetings. Units and RMs follow the meetings
      // wall; the file itself is cut by that wall on the server, whatever is picked here.
      const meetingWall = await resolveMeetingScope(tx, session);
      const exportRms = await loadMeetingRmOptions(tx, session, meetingWall);
      const exportUnits = showScopePicker ? scopeUnits : (await loadScopeUnits(tx, session)).units;
      // Event invitations (clients and leads), cut to what this person may see and to the page's filters.
      const eventRows = await loadEventReport(tx, session, { sp, mine: sp.mine === "1" });
      const eventOptions = await listLeadEvents(tx, session.tenantId);
      return { rows: rows.rows as any[], stats: stats.rows[0] as any, scopeUnits, scopeMembers, breakdown, exportRms, exportUnits, eventRows, eventOptions };
    },
    { userId: session.userId, branchId: session.branchId, roles: session.roles }
  );

  const s = data.stats;

  return (
    <div className="space-y-6 max-w-7xl">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><ActivityIcon className="size-6 text-brand-cyan" /> Activity Log</h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Export = this log (calls, emails, visits, notes). Meetings keep their own export beside it. */}
          <ExportActivitiesButton
            units={data.exportUnits ?? []}
            rms={(data.exportRms ?? []).map((r: any) => ({ value: String(r.id), label: r.name ?? "—" }))}
          />
          <ExportEventReportButton
            events={data.eventOptions.map((e) => ({ value: e.key, label: e.label }))}
            units={data.exportUnits ?? []}
            rms={(data.exportRms ?? []).map((r: any) => ({ value: String(r.id), label: r.name ?? "—" }))}
          />
          <ExportMeetingsButton
            label="Export meetings"
            units={data.exportUnits ?? []}
            rms={(data.exportRms ?? []).map((r: any) => ({ value: String(r.id), label: r.name ?? "—" }))}
          />
          <LogActivityButton />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat icon={ActivityIcon} label="Activities (total)" value={s?.total ?? 0} />
        <Stat icon={Phone} label="Calls today" value={s?.calls_today ?? 0} tone="blue" />
        <Stat icon={MapPin} label="Visits this week" value={s?.visits_week ?? 0} tone="emerald" />
        <Stat icon={StickyNote} label="Follow-ups due" value={s?.followups_due ?? 0} tone="amber" />
      </div>

      {showScopePicker && (
        <>
          <ScopeFilterBar
            basePath="/dashboard/activities"
            units={data.scopeUnits}
            members={data.scopeMembers}
            selectedUnit={scopeSel.unit}
            selectedMember={scopeSel.rm}
          />
          <ScopeBreakdownCards
            basePath="/dashboard/activities"
            noun="activities"
            byUnit={(data.breakdown.byDesk ?? []).map((d) => ({ label: d.label, count: d.n, unitValue: d.desk_id ? `d:${d.desk_id}` : null }))}
            byMember={(data.breakdown.byRm ?? []).map((r) => ({ label: r.label, count: r.n, memberId: r.rm_id }))}
          />
        </>
      )}

      <CompactFilterBar
        totalCount={data.rows.length}
        filters={[
          { type: "search", key: "q", placeholder: "Search subject, notes, client…" },
          { type: "multi", key: "kind", label: "Type", options: KIND_OPTS },
          dateRangeFilter("created", "Activity date"),
          ...(seesTeam ? [{ type: "select" as const, key: "mine", label: "Owner", options: [{ value: "1", label: "Logged by me" }] }] : []),
        ]}
        rightSlot={
          <CustomViews viewsKey="views:activities" presets={[
            { id: "calls", name: "Calls only", params: "kind=call" },
            { id: "visits", name: "Field visits", params: "kind=visit" },
          ]} />
        }
      />

      <EventReportSection rows={data.eventRows} />

      <div className="card-surface table-scroll">
        {data.rows.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted-foreground">No activities yet. Use <strong>Log activity</strong>, or <strong>Check In</strong> / <strong>Log activity</strong> from a client or lead.</div>
        ) : (
          <ActivityLogTable
            rows={data.rows.map((a) => ({
              id: a.id,
              kind: a.kind,
              direction: a.direction,
              status: a.status,
              subject: a.subject,
              notes: a.notes,
              occurredAt: new Date(a.occurred_at).toISOString(),
              durationSec: a.duration_sec ?? null,
              locationLabel: a.location_label ?? null,
              nextFollowupAt: a.next_followup_at ? new Date(a.next_followup_at).toISOString() : null,
              ownerName: a.owner_name ?? null,
              subjectType: a.subject_type,
              subjectId: a.subject_id,
              subjectName: a.subject_name ?? null,
              subjectPhone: a.subject_phone ?? null,
            }))}
          />
        )}
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value, tone }: { icon: any; label: string; value: number; tone?: "blue" | "emerald" | "amber" }) {
  const color = tone === "blue" ? "text-blue-600" : tone === "emerald" ? "text-emerald-600" : tone === "amber" ? "text-amber-600" : "text-foreground";
  return (
    <div className="card-surface p-4">
      <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">{label}</span><Icon className="size-3.5 text-muted-foreground" /></div>
      <div className={`text-2xl font-bold mt-1 tabular-nums ${color}`}>{value}</div>
    </div>
  );
}
