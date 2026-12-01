"use client";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export function Dialog({ open, onClose, title, children, footer, width = "max-w-lg" }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal className={cn("flex max-h-[80vh] w-full flex-col rounded-lg border bg-panel shadow-2xl", width)}>
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-fg-muted hover:bg-bg-muted" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="scrollbar-thin flex-1 overflow-auto p-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t px-4 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Small centred confirmation: icon, title, message and two full-width buttons. */
export function ConfirmDialog({ open, onClose, onConfirm, icon, title, message, confirmLabel = "Confirm", busy }: { open: boolean; onClose: () => void; onConfirm: () => void; icon?: ReactNode; title: ReactNode; message?: ReactNode; confirmLabel?: string; busy?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="alertdialog" aria-modal className="ma-pop w-full max-w-[320px] rounded-xl border bg-panel p-5 text-center shadow-2xl">
        {icon && <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent">{icon}</div>}
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {message && <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">{message}</p>}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={onClose} className="h-8 rounded-md border bg-panel text-[13px] font-medium hover:bg-bg-muted">Cancel</button>
          <button autoFocus disabled={busy} onClick={onConfirm} className="h-8 rounded-md bg-accent text-[13px] font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-60">{confirmLabel}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
