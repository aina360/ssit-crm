"use client";

/**
 * A long note in a table cell: the first three lines, and the whole text in a popup when it is clicked.
 * Keeps every row of the AMC meetings table the same short height however much was written.
 */

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function ExpandableNote({ text, title }: { text: string | null | undefined; title: string }) {
  const [open, setOpen] = useState(false);
  const value = (text ?? "").trim();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!value) return <span className="text-muted-foreground">—</span>;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Click to read all of it"
        // The cell forces nowrap, so the width is fixed here and the text wraps inside the button.
        className="block w-72 text-left whitespace-pre-wrap break-words line-clamp-3 cursor-pointer hover:text-brand-cyan"
      >
        {value}
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpen(false)}>
            <div
              role="dialog"
              aria-label={title}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[85vh] bg-card border rounded-xl shadow-2xl flex flex-col"
            >
              <div className="px-5 py-3 border-b flex items-center justify-between gap-3">
                <div className="font-semibold text-sm min-w-0 truncate">{title}</div>
                <button onClick={() => setOpen(false)} className="rounded p-1 hover:bg-accent shrink-0" aria-label="Close">
                  <X className="size-4" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto text-sm whitespace-pre-wrap break-words">{value}</div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
