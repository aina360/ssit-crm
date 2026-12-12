import { handleApiError } from "@/lib/api/error-handler";
/**
 * GET /api/activities/export-events - the event report as .xlsx: who was invited to the firm's events and who
 * came: the RM-wise counts first, then one row per client / lead per event.
 *
 * Filters (all optional):
 *   created_from / created_to   yyyy-mm-dd, inclusive - the day the answer was marked
 *   event                       one event's key
 *   unit                        "b:<branchId>" | "d:<deskId>"  (of the RM)
 *   rm                          one RM's id
 *
 * Who sees what is decided by loadEventReport, whatever filters are asked for: an RM their own, a branch head
 * their branch, the owner / firm-wide view everything.
 */

import { NextRequest } from "next/server";
import * as XLSX from "xlsx";
import { withTenant } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { loadTenantLicense } from "@/lib/auth/license";
import { isFieldAllowed } from "@/lib/auth/field-gate";
import { recordAudit, clientMetaFromHeaders } from "@/lib/audit";
import { loadEventReport, summariseByRm } from "@/lib/events/report";

export const dynamic = "force-dynamic";

function istDate(d: Date): string {
  if (isNaN(d.getTime())) return "";
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
const yes = (v: boolean) => (v ? "Yes" : "");

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    const license = await loadTenantLicense(session.tenantId, session.roles);
    const showPhone = isFieldAllowed(license, "investor", "phone");
    const sp: Record<string, string | undefined> = {};
    req.nextUrl.searchParams.forEach((v, k) => {
      sp[k] = v;
    });

    const rows = await withTenant(
      session.tenantId,
      async (tx) => {
        const r = await loadEventReport(tx, session, { sp });
        // DPDP: a bulk read of client details leaves an access trail.
        await recordAudit(tx, {
          tenantId: session.tenantId,
          actorUserId: session.userId,
          action: "event_report.export",
          entityType: "activity",
          entityId: session.tenantId,
          piiAccessed: { phone: showPhone } as any,
          after: { count: r.length, filters: sp } as any,
          ...clientMetaFromHeaders(req.headers),
        });
        return r;
      },
      { userId: session.userId, branchId: session.branchId, roles: session.roles }
    );

    const detail = rows.map((r) => {
      const row: Record<string, any> = {
        "Client name": r.name,
        "Client / Lead": r.subjectType === "investor" ? "Client" : "Lead",
        Event: r.eventLabel,
        Invited: yes(r.status !== "not_invited"),
        "Invited & came": yes(r.status === "invited_came"),
        "Invited, not came": yes(r.status === "invited_not_came"),
        "Not invited": yes(r.status === "not_invited"),
        RM: r.rmName ?? "",
      };
      if (showPhone) row["Phone"] = r.phone ?? "";
      row["Marked by"] = r.markedByName ?? "";
      row["Marked on"] = istDate(r.markedAt);
      return row;
    });
    const summary = summariseByRm(rows).map((s) => ({
      RM: s.rmName,
      Invited: s.invited,
      "Invited & came": s.came,
      "Invited, not came": s.notCame,
      "Not invited": s.notInvited,
    }));
    if (summary.length > 1) {
      const total = (k: "Invited" | "Invited & came" | "Invited, not came" | "Not invited") => summary.reduce((n, s) => n + s[k], 0);
      summary.push({
        RM: "Total",
        Invited: total("Invited"),
        "Invited & came": total("Invited & came"),
        "Invited, not came": total("Invited, not came"),
        "Not invited": total("Not invited"),
      });
    }

    const sheet = (data: Record<string, any>[], empty: string) => {
      // Always emit at least a header row so an empty filter still downloads a valid file.
      const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ [empty]: "(nothing matches the chosen filters)" }]);
      if (data.length) ws["!cols"] = Object.keys(data[0]).map((k) => ({ wch: /name|event|^rm$|marked by/i.test(k) ? 30 : Math.max(12, k.length + 2) }));
      return ws;
    };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet(summary, "RM"), "RM wise");
    XLSX.utils.book_append_sheet(wb, sheet(detail, "Client name"), "Clients");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const stamp = new Date().toISOString().slice(0, 10);
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="event-report-${stamp}.xlsx"`,
        "Cache-Control": "no-store",
        "X-Row-Count": String(detail.length),
      },
    });
  } catch (err: any) {
    return handleApiError(err);
  }
}
