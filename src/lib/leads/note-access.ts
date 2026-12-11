import { requireLeadView, loadViewableLead } from "@/lib/leads/access";
import type { SessionUser } from "@/lib/auth/session";
import type { Tx } from "@/db/client";

/**
 * Who may read and write the running notes on a lead.
 *
 * Same rule as opening the lead itself: lead view capability, and inside the data wall (a lead owned by someone
 * in your branch, or by you). Notes on a shared lead are shared, so a colleague who can open the lead reads
 * every note and its files; only the author changes or removes their own.
 */
export async function assertLeadNotesVisible(tx: Tx, session: SessionUser, leadId: string) {
  requireLeadView(session);
  const lead = await loadViewableLead(tx, session, leadId);
  if (!lead) throw Object.assign(new Error("lead not found"), { status: 404 });
  return lead;
}
