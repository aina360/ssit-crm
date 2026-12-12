import { sql, type SQL } from "drizzle-orm";
import type { SessionUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import { investorScopeSqlOrOwn } from "@/lib/investors/access";
import { leadScopeSql } from "@/lib/leads/access";
import { scopeFilterSql, parseScope } from "@/lib/scope/view-filter";
import { dateRangeCond } from "@/lib/filters/date-range";
import type { ClientEventStatus } from "@/db/schema";

/**
 * Who was invited to the firm's events, and who came: every client and lead mark, one row each.
 *
 * Each row belongs to an RM - the client's relationship RM (else service RM), the lead's owner, else whoever
 * marked it. Who sees which rows:
 *   owner / firm-wide view  everything
 *   branch head             their branch's, inside the same data wall as the client and lead lists
 *   everyone else           only rows where they are the RM (or service RM) or marked it themselves
 * A lead that was converted is skipped: its marks were copied onto the client.
 */
export type EventReportRow = {
  subjectType: "investor" | "lead";
  subjectId: string;
  name: string;
  phone: string | null;
  rmId: string | null;
  rmName: string | null;
  eventKey: string;
  eventLabel: string;
  status: ClientEventStatus;
  markedByName: string | null;
  markedAt: Date;
};

export type EventRmSummary = { rmId: string | null; rmName: string; invited: number; came: number; notCame: number; notInvited: number };

export async function loadEventReport(
  tx: any,
  session: SessionUser,
  /** `sp`: created_from / created_to (day marked), event (key), unit, rm. `mine`: only my own rows. */
  opts: { sp?: Record<string, string | undefined>; mine?: boolean; limit?: number } = {}
): Promise<EventReportRow[]> {
  const sp = opts.sp ?? {};
  const limit = opts.limit ?? 20000;
  const firmWide = can(session.roles, "dashboard.view.owner", (session as any).permissions);
  const ownOnly = opts.mine || (!firmWide && !session.roles.includes("branch_head"));
  const me = sql`${session.userId}::uuid`;
  const scopeSel = parseScope(sp);
  const eventKey = (sp.event ?? "").trim();

  const shared = (rmExpr: string): SQL[] => {
    const out: SQL[] = [sql`e.tenant_id = ${session.tenantId}::uuid`, scopeFilterSql(scopeSel, session.tenantId, rmExpr)];
    if (eventKey) out.push(sql`e.event_key = ${eventKey}`);
    const dr = dateRangeCond(sp, "created", "e.updated_at");
    if (dr) out.push(dr);
    return out;
  };
  const rows: any[] = [];

  // Clients
  const clientRm = "COALESCE(i.rm_id, i.service_rm_id, e.set_by_user_id)";
  const clientConds = [...shared(clientRm), sql`i.deleted_at IS NULL`, await investorScopeSqlOrOwn(tx, session, "i")];
  if (ownOnly) clientConds.push(sql`(i.rm_id = ${me} OR i.service_rm_id = ${me} OR e.set_by_user_id = ${me})`);
  const clients = await tx.execute(sql`
    SELECT 'investor' AS subject_type, i.id AS subject_id, i.name, i.phone,
           rm.id AS rm_id, rm.name AS rm_name, e.event_key, e.event_label, e.status,
           mb.name AS marked_by_name, e.updated_at AS marked_at
      FROM client_event_status e
      JOIN investors i ON i.id = e.investor_id AND i.tenant_id = e.tenant_id
      LEFT JOIN users rm ON rm.id = ${sql.raw(clientRm)}
      LEFT JOIN users mb ON mb.id = e.set_by_user_id
     WHERE ${sql.join(clientConds, sql` AND `)}
     ORDER BY e.updated_at DESC
     LIMIT ${limit}
  `);
  rows.push(...(clients.rows as any[]));

  // Leads
  if (can(session.roles, "lead.view.all", session.permissions) || can(session.roles, "lead.view.assigned", session.permissions)) {
    const leadRm = "COALESCE(l.owner_id, e.set_by_user_id)";
    const leadConds = [...shared(leadRm), sql`l.deleted_at IS NULL`, sql`l.converted_investor_id IS NULL`, await leadScopeSql(tx, session, "l")];
    if (ownOnly) leadConds.push(sql`(l.owner_id = ${me} OR e.set_by_user_id = ${me})`);
    const leadRows = await tx.execute(sql`
      SELECT 'lead' AS subject_type, l.id AS subject_id, l.name, l.phone,
             rm.id AS rm_id, rm.name AS rm_name, e.event_key, e.event_label, e.status,
             mb.name AS marked_by_name, e.updated_at AS marked_at
        FROM lead_event_status e
        JOIN leads l ON l.id = e.lead_id AND l.tenant_id = e.tenant_id
        LEFT JOIN users rm ON rm.id = ${sql.raw(leadRm)}
        LEFT JOIN users mb ON mb.id = e.set_by_user_id
       WHERE ${sql.join(leadConds, sql` AND `)}
       ORDER BY e.updated_at DESC
       LIMIT ${limit}
    `);
    rows.push(...(leadRows.rows as any[]));
  }

  return rows
    .map((r) => ({
      subjectType: r.subject_type,
      subjectId: r.subject_id,
      name: r.name ?? "",
      phone: r.phone ?? null,
      rmId: r.rm_id ?? null,
      rmName: r.rm_name ?? null,
      eventKey: r.event_key,
      eventLabel: r.event_label,
      status: r.status as ClientEventStatus,
      markedByName: r.marked_by_name ?? null,
      markedAt: new Date(r.marked_at),
    }))
    .sort((a, b) => b.markedAt.getTime() - a.markedAt.getTime())
    .slice(0, limit);
}

/** Counts per RM. "Invited" is everyone who was invited, whether they came or not. */
export function summariseByRm(rows: EventReportRow[]): EventRmSummary[] {
  const by = new Map<string, EventRmSummary>();
  for (const r of rows) {
    const key = r.rmId ?? "none";
    const s = by.get(key) ?? { rmId: r.rmId, rmName: r.rmName ?? "No RM", invited: 0, came: 0, notCame: 0, notInvited: 0 };
    if (r.status === "not_invited") s.notInvited++;
    else {
      s.invited++;
      if (r.status === "invited_came") s.came++;
      else s.notCame++;
    }
    by.set(key, s);
  }
  return [...by.values()].sort((a, b) => a.rmName.localeCompare(b.rmName));
}
