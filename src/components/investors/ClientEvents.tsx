"use client";

/**
 * "Events" on a client: pick one of the firm's events, then say whether the client was invited and, if so,
 * whether they came. Each answer shows as a label on the client (the chips in this file are the same ones
 * the client page and the clients list show).
 */

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, Loader2, Plus, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";

export type ClientEventMark = { eventKey: string; eventLabel: string; status: StatusKey };
type StatusKey = "invited_came" | "invited_not_came" | "not_invited";

export const EVENT_STATUS_LABEL: Record<StatusKey, string> = {
  invited_came: "Invited & came",
  invited_not_came: "Invited, not came",
  not_invited: "Not invited",
};

const EVENT_STATUS_TONE: Record<StatusKey, string> = {
  invited_came: "bg-emerald-50 text-emerald-700 border-emerald-200",
  invited_not_came: "bg-amber-50 text-amber-700 border-amber-200",
  not_invited: "bg-slate-100 text-slate-600 border-slate-200",
};

/** The label on a client for one event. */
export function EventChip({ mark, small }: { mark: ClientEventMark; small?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border whitespace-nowrap ${small ? "text-[10px] px-1.5 py-px" : "text-xs px-2 py-0.5"} ${EVENT_STATUS_TONE[mark.status]}`}
      title={`${mark.eventLabel}: ${EVENT_STATUS_LABEL[mark.status]}`}
    >
      <span className="font-medium max-w-[10rem] truncate">{mark.eventLabel}</span>
      <span className="opacity-80">· {EVENT_STATUS_LABEL[mark.status]}</span>
    </span>
  );
}

type EventOption = { key: string; label: string };

/** For a client pass `investorId`; for another record (a lead) pass its events endpoint as `apiBase`. */
export function ClientEventsButton({ investorId, apiBase, canEdit }: { investorId?: string; apiBase?: string; canEdit: boolean }) {
  const base = apiBase ?? `/api/investors/${investorId}/events`;
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [marks, setMarks] = useState<ClientEventMark[]>([]);
  const [eventKey, setEventKey] = useState("");
  /** The "Invited" button was pressed; its two outcomes are showing. */
  const [invited, setInvited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** The "Add new event" box: shown while typing a new event's name. */
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const box = useRef<HTMLDivElement>(null);

  // Load the firm's events and this client's marks each time it opens.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    setErr(null);
    fetch(base)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!alive) return;
        if (!r.ok) {
          setErr(j.error ?? `Could not load events (${r.status})`);
          return;
        }
        setEvents(j.events ?? []);
        setMarks(j.statuses ?? []);
      })
      .catch(() => alive && setErr("Could not reach the server."))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open, base]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = marks.find((m) => m.eventKey === eventKey)?.status ?? null;

  async function save(status: StatusKey | null, key = eventKey) {
    if (!key) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(base, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventKey: key, status }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(j.error ?? `Could not save (${res.status})`);
        return;
      }
      setMarks((prev) => {
        const rest = prev.filter((m) => m.eventKey !== key);
        return status ? [...rest, { eventKey: key, eventLabel: j.eventLabel ?? key, status }].sort((a, b) => a.eventLabel.localeCompare(b.eventLabel)) : rest;
      });
      setInvited(false);
      toast.success(status ? `Marked: ${EVENT_STATUS_LABEL[status]}` : "Mark removed");
      router.refresh();
    } catch {
      setErr("Could not reach the server. Nothing was saved.");
    } finally {
      setBusy(false);
    }
  }

  const pick = (key: string) => {
    setEventKey(key);
    setInvited(false);
    setErr(null);
  };

  /** Add a new event to the firm's list, then select it so the answer can be given right away. */
  async function addEvent() {
    const label = newName.trim();
    if (label.length < 2) {
      setErr("Type the event's name (at least 2 letters).");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(base, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.event) {
        setErr(j.error ?? `Could not add the event (${res.status})`);
        return;
      }
      const ev: EventOption = j.event;
      setEvents((prev) => (prev.some((e) => e.key === ev.key) ? prev : [...prev, ev].sort((a, b) => a.label.localeCompare(b.label))));
      setNewName("");
      setAdding(false);
      pick(ev.key);
      toast.success(`Event added: ${ev.label}`);
    } catch {
      setErr("Could not reach the server. Nothing was added.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="btn-secondary text-xs inline-flex items-center gap-1"
        title="Mark which events this person was invited to"
      >
        <CalendarDays className="size-3.5" /> Events
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-2 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border bg-card shadow-xl p-4 space-y-3">
          <div className="text-sm font-semibold">Events</div>

          {loading ? (
            <div className="py-6 grid place-items-center text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
            </div>
          ) : (
            <>
              {events.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  The firm has no events yet.{canEdit ? " Add the first one below." : ""}
                </p>
              )}
              {events.length > 0 && (
              <label className="block">
                <div className="text-xs font-medium mb-1">Event</div>
                <select
                  value={eventKey}
                  onChange={(e) => pick(e.target.value)}
                  className="w-full border rounded-md px-3 py-2 text-sm bg-background"
                >
                  <option value="">Select an event…</option>
                  {events.map((e) => (
                    <option key={e.key} value={e.key}>
                      {e.label}
                      {marks.some((m) => m.eventKey === e.key) ? " ✓" : ""}
                    </option>
                  ))}
                </select>
              </label>
              )}

              {canEdit && (adding || events.length === 0 ? (
                <div className="space-y-1.5">
                  <div className="text-xs font-medium">New event</div>
                  <div className="flex gap-2">
                    <input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void addEvent();
                        }
                      }}
                      maxLength={120}
                      placeholder="e.g. Mumbai Investor Meet 2026"
                      className="flex-1 min-w-0 border rounded-md px-3 py-2 text-sm bg-background"
                      autoFocus={events.length > 0}
                    />
                    <button
                      type="button"
                      onClick={addEvent}
                      disabled={busy || newName.trim().length < 2}
                      className="btn-primary text-xs inline-flex items-center gap-1 disabled:opacity-60"
                    >
                      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />} Add
                    </button>
                  </div>
                  {events.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdding(false);
                        setNewName("");
                        setErr(null);
                      }}
                      className="text-xs text-muted-foreground hover:underline"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  className="text-xs text-brand-cyan hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="size-3.5" /> Add new event
                </button>
              ))}

              {eventKey && canEdit && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <ChoiceButton
                      active={invited || current === "invited_came" || current === "invited_not_came"}
                      disabled={busy}
                      onClick={() => setInvited(true)}
                    >
                      Invited
                    </ChoiceButton>
                    <ChoiceButton active={!invited && current === "not_invited"} disabled={busy} onClick={() => save("not_invited")}>
                      Not invited
                    </ChoiceButton>
                  </div>
                  {(invited || current === "invited_came" || current === "invited_not_came") && (
                    <div className="grid grid-cols-2 gap-2 pl-3 border-l-2 border-brand-cyan/40">
                      <ChoiceButton active={current === "invited_came"} disabled={busy} onClick={() => save("invited_came")}>
                        Invited &amp; came
                      </ChoiceButton>
                      <ChoiceButton active={current === "invited_not_came"} disabled={busy} onClick={() => save("invited_not_came")}>
                        Invited, not came
                      </ChoiceButton>
                    </div>
                  )}
                </div>
              )}
              {eventKey && !canEdit && <p className="text-xs text-muted-foreground">You can see these marks but not change them.</p>}
            </>
          )}

          {err && <div className="text-xs text-rose-600">{err}</div>}

          {marks.length > 0 && (
            <div className="border-t pt-3">
              <div className="text-xs font-medium text-muted-foreground mb-1.5">Marked here</div>
              <ul className="space-y-1.5">
                {marks.map((m) => (
                  <li key={m.eventKey} className="flex items-center justify-between gap-2">
                    <EventChip mark={m} small />
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => save(null, m.eventKey)}
                        disabled={busy}
                        className="rounded p-1 text-muted-foreground hover:bg-accent shrink-0"
                        title="Remove this mark"
                        aria-label={`Remove ${m.eventLabel}`}
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ChoiceButton({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg border px-2 py-2 text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors disabled:opacity-60 ${
        active ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-accent"
      }`}
    >
      {active && <Check className="size-3" />}
      {children}
    </button>
  );
}
