"use client";

/**
 * The AMC meetings list: a short row per meeting; clicking a row opens a card with everything about it,
 * the notes and the follow-up each in their own scrollable box so a long write-up stays readable.
 */

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { X, ExternalLink } from "lucide-react";

export type AmcMeetingRow = {
  id: string;
  /** Already formatted, e.g. "09 Dec 2026". */
  date: string;
  amcId: string;
  amcName: string;
  subject: string;
  /** Already labelled, e.g. "Office"; null when none was set. */
  mode: string | null;
  attendees: string | null;
  collaborators: string | null;
  notes: string | null;
  followUp: string | null;
  addedBy: string | null;
};

export function AmcMeetingsTable({ rows, linkAmc }: { rows: AmcMeetingRow[]; linkAmc: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = rows.find((r) => r.id === openId) ?? null;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenId(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <div className="card-surface table-scroll">
        <table className="w-full text-xs min-w-[760px]">
          <thead className="bg-muted/50 text-muted-foreground sticky top-0 z-10">
            <tr>
              <th className="px-3 py-2 text-left">Date</th>
              <th className="px-3 py-2 text-left">AMC</th>
              <th className="px-3 py-2 text-left">Subject</th>
              <th className="px-3 py-2 text-left">Mode</th>
              <th className="px-3 py-2 text-left">Notes</th>
              <th className="px-3 py-2 text-left">Added by</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr
                key={m.id}
                tabIndex={0}
                role="button"
                aria-label={`Open ${m.amcName}: ${m.subject}`}
                onClick={() => setOpenId(m.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setOpenId(m.id);
                  }
                }}
                className="border-t cursor-pointer hover:bg-slate-50/80 focus:bg-slate-50/80 focus:outline-none"
              >
                <td className="px-3 py-2.5 whitespace-nowrap">{m.date}</td>
                <td className="px-3 py-2.5 font-medium whitespace-nowrap">{m.amcName}</td>
                <td className="px-3 py-2.5 whitespace-nowrap max-w-[16rem] truncate">{m.subject}</td>
                <td className="px-3 py-2.5">
                  {m.mode ? <span className="chip bg-secondary text-[10px]">{m.mode}</span> : <span className="text-muted-foreground">—</span>}
                </td>
                <td className="px-3 py-2.5 text-muted-foreground max-w-[18rem] truncate">{m.notes?.replace(/\s+/g, " ").trim() || "—"}</td>
                <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">{m.addedBy || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpenId(null)}>
            <div
              role="dialog"
              aria-label={`${open.amcName}: ${open.subject}`}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[88vh] bg-card border rounded-xl shadow-2xl flex flex-col"
            >
              <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-semibold text-base break-words">{open.subject}</h2>
                  <p className="text-sm text-muted-foreground">
                    {open.amcName}
                    {open.mode ? ` · ${open.mode}` : ""}
                  </p>
                </div>
                <button onClick={() => setOpenId(null)} className="rounded p-1 hover:bg-accent shrink-0" aria-label="Close">
                  <X className="size-4" />
                </button>
              </div>

              <div className="px-5 pb-2 overflow-y-auto space-y-4 text-sm">
                <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1.5">
                  <Detail label="Date" value={open.date} />
                  <Detail label="Attendees" value={open.attendees} />
                  <Detail label="Collaborators" value={open.collaborators} />
                  <Detail label="Added by" value={open.addedBy} />
                </dl>
                <TextBox label="Notes" text={open.notes} empty="No notes recorded." />
                {open.followUp?.trim() ? <TextBox label="Follow-up" text={open.followUp} empty="" /> : null}
              </div>

              <div className="px-5 py-3 border-t flex justify-end gap-2">
                <button onClick={() => setOpenId(null)} className="btn-secondary">
                  Close
                </button>
                {linkAmc && (
                  <Link href={`/dashboard/amc-empanelments/${open.amcId}?tab=meetings`} className="btn-secondary inline-flex items-center gap-1.5">
                    Open AMC <ExternalLink className="size-3.5" />
                  </Link>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words">{value?.trim() || "—"}</dd>
    </>
  );
}

/** A labelled box with its own scrollbar, so a long text never stretches the card. */
function TextBox({ label, text, empty }: { label: string; text: string | null; empty: string }) {
  const value = (text ?? "").trim();
  return (
    <div>
      <div className="text-xs font-medium text-muted-foreground mb-1.5">{label}</div>
      <div className="rounded-lg bg-muted/60 border p-3 h-56 max-h-[40vh] overflow-y-auto whitespace-pre-wrap break-words leading-relaxed">
        {value || <span className="text-muted-foreground">{empty}</span>}
      </div>
    </div>
  );
}
