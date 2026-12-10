"use client";

/**
 * The Activity Log list. A row is short (type, subject / client, a one-line outcome, owner, when); clicking it
 * opens a card with everything logged, the notes in a box that scrolls, so a long write-up is readable.
 */

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Phone, MapPin, StickyNote, Activity as ActivityIcon, MessageCircle, X } from "lucide-react";
import { ContactQuickActions } from "@/components/common/ContactQuickActions";

export type ActivityRow = {
  id: string;
  kind: string;
  direction: string | null;
  status: string | null;
  subject: string | null;
  notes: string | null;
  /** ISO time. */
  occurredAt: string;
  durationSec: number | null;
  locationLabel: string | null;
  nextFollowupAt: string | null;
  ownerName: string | null;
  subjectType: string;
  subjectId: string;
  subjectName: string | null;
  subjectPhone: string | null;
};

const KIND_META: Record<string, { icon: any; tone: string; label: string }> = {
  call: { icon: Phone, tone: "bg-blue-50 text-blue-700", label: "Call" },
  visit: { icon: MapPin, tone: "bg-emerald-50 text-emerald-700", label: "Visit" },
  note: { icon: StickyNote, tone: "bg-slate-50 text-slate-600", label: "Note" },
  whatsapp: { icon: MessageCircle, tone: "bg-emerald-50 text-emerald-700", label: "WhatsApp" },
  email: { icon: MessageCircle, tone: "bg-violet-50 text-violet-700", label: "Email" },
  sms: { icon: MessageCircle, tone: "bg-blue-50 text-blue-700", label: "SMS" },
  other: { icon: ActivityIcon, tone: "bg-slate-50 text-slate-600", label: "Other" },
};

const SUBJECT_LABEL: Record<string, string> = { investor: "Client", lead: "Lead", family: "Family" };

const hrefFor = (t: string, id: string) =>
  t === "investor" ? `/dashboard/investors/${id}` : t === "lead" ? `/dashboard/leads/${id}` : `/dashboard/families/${id}`;

const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(iso));
const dayTime = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
const cap = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export function ActivityLogTable({ rows }: { rows: ActivityRow[] }) {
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
      <table className="w-full text-sm">
        <thead className="text-xs text-muted-foreground border-b sticky top-0 z-10 bg-card">
          <tr>
            <th className="text-left px-4 py-2 font-medium">Type</th>
            <th className="text-left py-2 font-medium">Subject / Client</th>
            <th className="text-left py-2 font-medium">Outcome</th>
            <th className="text-left py-2 font-medium">Owner</th>
            <th className="text-left py-2 font-medium">When</th>
            <th className="text-right py-2 font-medium pr-4">Reach</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const km = KIND_META[a.kind] ?? KIND_META.other;
            const Icon = km.icon;
            return (
              <tr
                key={a.id}
                tabIndex={0}
                aria-label={`Open activity: ${a.subject || km.label}`}
                onClick={() => setOpenId(a.id)}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    setOpenId(a.id);
                  }
                }}
                className="border-b last:border-0 hover:bg-secondary/40 focus:bg-secondary/40 focus:outline-none align-top cursor-pointer"
              >
                <td className="px-4 py-3">
                  <span className={`chip text-[10px] inline-flex items-center gap-1 ${km.tone}`}>
                    <Icon className="size-3" /> {km.label}
                  </span>
                  {a.direction && <div className="text-[10px] text-muted-foreground mt-1 capitalize">{a.direction}</div>}
                </td>
                <td className="py-3">
                  <div className="font-medium">{a.subject || <span className="text-muted-foreground italic">—</span>}</div>
                  <Link
                    href={hrefFor(a.subjectType, a.subjectId)}
                    onClick={(e) => e.stopPropagation()}
                    className="text-[11px] text-brand-cyan hover:underline"
                  >
                    {a.subjectName ?? "(unknown)"}
                  </Link>
                </td>
                <td className="py-3 text-xs max-w-[280px]">
                  <div className="truncate text-muted-foreground">{a.notes?.replace(/\s+/g, " ").trim() || "—"}</div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    {a.status ? <span className="capitalize">{a.status.replace(/_/g, " ")}</span> : null}
                    {a.durationSec ? ` · ${Math.round(a.durationSec / 60)}m` : ""}
                    {a.locationLabel ? ` · 📍 ${a.locationLabel}` : ""}
                  </div>
                </td>
                <td className="py-3 text-xs whitespace-nowrap">{a.ownerName ?? "—"}</td>
                <td className="py-3 text-xs whitespace-nowrap">{day(a.occurredAt)}</td>
                <td className="py-3 pr-4 text-right" onClick={(e) => e.stopPropagation()}>
                  <ContactQuickActions
                    phone={a.subjectPhone}
                    message={a.subjectName ? `Hi ${String(a.subjectName).split(" ")[0]}, ` : undefined}
                    show={["whatsapp", "call"]}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {open &&
        createPortal(
          <ActivityCard a={open} onClose={() => setOpenId(null)} />,
          document.body
        )}
    </>
  );
}

function ActivityCard({ a, onClose }: { a: ActivityRow; onClose: () => void }) {
  const km = KIND_META[a.kind] ?? KIND_META.other;
  const who = SUBJECT_LABEL[a.subjectType] ?? "Contact";
  const notes = (a.notes ?? "").trim();
  return (
    <div className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={a.subject || km.label}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[88vh] bg-card border rounded-xl shadow-2xl flex flex-col"
      >
        <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-semibold text-base break-words">{a.subject || km.label}</h2>
            <p className="text-sm text-muted-foreground break-words">
              {km.label} · {who}: {a.subjectName ?? "(unknown)"}
            </p>
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-accent shrink-0" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>

        <div className="px-5 pb-2 overflow-y-auto space-y-4 text-sm">
          <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1.5">
            <Detail label="When" value={dayTime(a.occurredAt)} />
            <Detail label="Direction" value={a.direction ? cap(a.direction) : null} />
            <Detail label="Status" value={a.status ? cap(a.status) : null} />
            <Detail label="Duration" value={a.durationSec ? `${Math.max(1, Math.round(a.durationSec / 60))} min` : null} />
            <Detail label="Location" value={a.locationLabel} />
            <Detail label="Next follow-up" value={a.nextFollowupAt ? dayTime(a.nextFollowupAt) : null} />
            <Detail label="Logged by" value={a.ownerName} />
          </dl>
          <div>
            <div className="text-xs font-medium text-muted-foreground mb-1.5">Notes</div>
            <div className="rounded-lg bg-muted/60 border p-3 h-56 max-h-[40vh] overflow-y-auto whitespace-pre-wrap break-words leading-relaxed">
              {notes || <span className="text-muted-foreground">No notes recorded.</span>}
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t flex justify-end gap-2">
          <button onClick={onClose} className="btn-secondary">
            Close
          </button>
          <Link href={hrefFor(a.subjectType, a.subjectId)} className="btn-secondary">
            Open {who.toLowerCase()}
          </Link>
        </div>
      </div>
    </div>
  );
}

/** A row of the card; left out when there is nothing to say. */
function Detail({ label, value }: { label: string; value: string | null }) {
  if (!value?.trim()) return null;
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words">{value}</dd>
    </>
  );
}
