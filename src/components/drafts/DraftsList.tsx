"use client";

/**
 * The Drafts list for tasks and meetings. A person opens and finishes their OWN drafts; the owner and
 * branch heads also see other people's (read-only) so unfinished work is visible, and the owner may
 * discard any of them.
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileClock, Loader2, Pencil, Trash2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import type { DraftRow } from "@/lib/drafts/access";

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });

export function DraftsList({
  rows,
  kind,
  currentUserId,
  canDeleteAny,
}: {
  rows: DraftRow[];
  kind: "task" | "meeting";
  currentUserId: string;
  canDeleteAny: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const noun = kind === "task" ? "task" : "meeting";
  const continueHref = (id: string) =>
    kind === "task" ? `/dashboard/tasks/new?draft=${id}` : `/dashboard/review-meetings/new?draft=${id}`;

  async function discard(r: DraftRow) {
    if (!confirm(`Discard the draft "${r.title || `Untitled ${noun}`}"?`)) return;
    setBusyId(r.id);
    try {
      const res = await fetch(`/api/drafts/${r.id}`, { method: "DELETE" });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        toast.error(j.error ?? `Failed (${res.status})`, "Could not discard");
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  if (rows.length === 0) {
    return (
      <div className="card-surface p-10 text-center text-sm text-muted-foreground">
        <FileClock className="size-7 mx-auto text-muted-foreground/50" />
        <div className="mt-2 font-medium">No drafts.</div>
        <p className="mt-1 text-xs">Use “Save as draft” on the {noun} form to keep something you are not ready to send.</p>
      </div>
    );
  }

  return (
    <div className="card-surface table-scroll">
      <table className="w-full text-sm min-w-[720px]">
        <thead className="bg-muted/50 text-muted-foreground text-xs">
          <tr>
            <th className="px-3 py-2 text-left">{kind === "task" ? "Task" : "Meeting"}</th>
            <th className="px-3 py-2 text-left">{kind === "task" ? "Assign to" : "With"}</th>
            <th className="px-3 py-2 text-left">{kind === "task" ? "Due" : "When"}</th>
            <th className="px-3 py-2 text-left">Saved by</th>
            <th className="px-3 py-2 text-left">Saved</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const mine = r.owner_user_id === currentUserId;
            const form = (r.payload?.form ?? {}) as Record<string, any>;
            const forWho =
              kind === "task"
                ? r.assignee_name || (mine ? "Myself" : "—")
                : String(r.payload?.subjectLabel ?? form.otherPartyName ?? "") || "—";
            const when =
              kind === "task"
                ? form.dueDate || "—"
                : form.meetingDay
                  ? `${form.meetingDay}${form.meetingTime ? ` ${form.meetingTime}` : ""}`
                  : "—";
            return (
              <tr key={r.id} className="border-t align-top">
                <td className="px-3 py-2">
                  <span className="font-medium">{r.title || `Untitled ${noun}`}</span>
                  <span className="chip ml-2 text-[10px] bg-slate-100 text-slate-500">draft</span>
                </td>
                <td className="px-3 py-2 text-muted-foreground">{forWho}</td>
                <td className="px-3 py-2 text-muted-foreground tabular-nums">{when}</td>
                <td className="px-3 py-2 text-muted-foreground">{mine ? "You" : r.owner_name || "—"}</td>
                <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">{fmtWhen(r.updated_at)}</td>
                <td className="px-3 py-2">
                  <div className="flex items-center justify-end gap-1">
                    {mine && (
                      <Link href={continueHref(r.id)} className="btn-secondary text-xs inline-flex items-center gap-1">
                        <Pencil className="size-3.5" /> Continue
                      </Link>
                    )}
                    {(mine || canDeleteAny) && (
                      <button
                        onClick={() => discard(r)}
                        disabled={busyId === r.id}
                        className="rounded p-1.5 hover:bg-rose-50 text-rose-500"
                        title="Discard draft"
                      >
                        {busyId === r.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
