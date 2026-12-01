"use client";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PickerOption<T extends string> { value: T; label: ReactNode; hint?: ReactNode; icon?: ReactNode }

/** Styled replacement for a native <select>: themed menu, rendered in a portal so dialogs don't clip it. */
export function Picker<T extends string>({ value, options, onChange, className, placeholder = "Select…" }: { value: T; options: PickerOption<T>[]; onChange: (v: T) => void; className?: string; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  const current = options.find((o) => o.value === value);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const up = window.innerHeight - r.bottom < 220 && r.top > 220;
    setPos({ left: r.left, top: up ? r.top - 4 : r.bottom + 4, width: Math.max(r.width, 200), up });
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          const i = options.findIndex((o) => o.value === value);
          const next = options[(i + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length];
          if (next) onChange(next.value);
        }}
        className={cn("flex h-8 w-full min-w-0 items-center gap-2 rounded-md border bg-panel px-2.5 text-left text-[12.5px] outline-none transition-colors hover:border-border-strong focus-visible:border-accent", open && "border-accent", className)}
      >
        {current?.icon}
        <span className="min-w-0 flex-1 truncate">{current ? current.label : <span className="text-fg-subtle">{placeholder}</span>}</span>
        {current?.hint && <span className="shrink-0 text-[10.5px] text-fg-subtle">{current.hint}</span>}
        <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-fg-subtle transition-transform", open && "rotate-180")} />
      </button>
      {open && pos && createPortal(
        <>
          <div className="fixed inset-0 z-[60]" onMouseDown={() => setOpen(false)} />
          <div
            role="listbox"
            className="ma-pop scrollbar-thin fixed z-[61] max-h-60 overflow-auto rounded-md border bg-panel py-1 shadow-xl"
            style={{ left: pos.left, width: pos.width, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
          >
            {options.map((o) => (
              <button
                key={o.value}
                role="option"
                aria-selected={o.value === value}
                onClick={() => { onChange(o.value); setOpen(false); }}
                className={cn("flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[12.5px] hover:bg-bg-muted", o.value === value && "bg-accent-soft")}
              >
                {o.icon}
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {o.hint && <span className="shrink-0 text-[10.5px] text-fg-subtle">{o.hint}</span>}
                <Check className={cn("h-3.5 w-3.5 shrink-0 text-accent", o.value !== value && "invisible")} />
              </button>
            ))}
            {options.length === 0 && <p className="px-2.5 py-2 text-[12px] text-fg-subtle">Nothing to pick</p>}
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
