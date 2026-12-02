"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { isContainer, kindOf, toShell, TYPE_CLASS } from "./bson-format";
import { ShellHighlight } from "./shell-highlight";

const DELAY_MS = 350;
const MAX_W = 420;

interface Peek { field: string; value: unknown; rect: DOMRect }

/**
 * Hover-to-peek for table cells (like a long-press preview on Android): after a short hover on a
 * truncated cell, a small card shows the full value. One shared instance per table.
 */
export function useCellPeek() {
  const [peek, setPeek] = useState<Peek | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setPeek(null);
  }, []);

  /** Spread onto a <td>. Only shows when the cell content is actually cut off. */
  const bind = useCallback(
    (field: string, value: unknown) => ({
      onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
        const el = e.currentTarget;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          const cut = el.scrollWidth > el.clientWidth + 1;
          if (cut) setPeek({ field, value, rect: el.getBoundingClientRect() });
        }, DELAY_MS);
      },
      onMouseLeave: clear,
    }),
    [clear],
  );

  // Hide on scroll so the card never floats away from its cell.
  useEffect(() => {
    if (!peek) return;
    window.addEventListener("scroll", clear, true);
    return () => window.removeEventListener("scroll", clear, true);
  }, [peek, clear]);

  const node = peek ? <PeekCard peek={peek} /> : null;
  return { bind, node, clear };
}

function PeekCard({ peek }: { peek: Peek }) {
  const kind = kindOf(peek.value);
  const container = isContainer(peek.value);
  // Place ABOVE the cell (out of the cursor's way); flip below only when there isn't room above.
  // The card is anchored by its bottom edge, so its real height never matters.
  const ROOM_NEEDED = 90;
  const fitsAbove = peek.rect.top - ROOM_NEEDED > 8;
  const left = Math.max(8, Math.min(peek.rect.left, window.innerWidth - MAX_W - 8));
  const style: React.CSSProperties = fitsAbove
    ? { bottom: window.innerHeight - peek.rect.top + 6, left, maxWidth: MAX_W, maxHeight: peek.rect.top - 14 }
    : { top: peek.rect.bottom + 6, left, maxWidth: MAX_W };

  return createPortal(
    <div style={style} className="pointer-events-none fixed z-[60] min-w-[160px] rounded-lg border bg-panel shadow-xl ma-pop">
      <div className="flex items-center gap-1.5 border-b bg-bg-subtle px-2.5 py-1 text-[11px]">
        <span className="truncate font-semibold">{peek.field}</span>
        <span className="text-fg-subtle">{kind}</span>
      </div>
      <div className="max-h-[200px] overflow-hidden px-2.5 py-1.5 font-mono text-[12px] leading-[18px]">
        {container ? (
          <pre className="whitespace-pre-wrap break-all"><ShellHighlight text={clip(toShell(peek.value))} /></pre>
        ) : (
          <span className={cn("whitespace-pre-wrap break-all", TYPE_CLASS[kind] ?? "text-fg")}>{clip(display(peek.value, kind))}</span>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** The card shows ~200px of text; highlighting a huge value would create thousands of nodes for nothing. */
const clip = (t: string) => (t.length > 2000 ? `${t.slice(0, 2000)}…` : t);

function display(v: unknown, kind: string) {
  if (kind === "String") return JSON.stringify(v);
  if (kind === "Date") { const d = v as Date; return Number.isNaN(d.getTime()) ? "Invalid Date" : d.toISOString(); }
  if (kind === "ObjectId") return `ObjectId('${(v as { toHexString(): string }).toHexString()}')`;
  return toShell(v);
}
