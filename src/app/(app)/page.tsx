"use client";
import Link from "next/link";
import { Plus, Server } from "lucide-react";
import { useMe } from "@/features/shell/use-me";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/misc";
import { colorOf } from "@/features/sidebar/connection-colors";

/** Welcome screen (Compass-style), with our own artwork. */
export default function Welcome() {
  const me = useMe();
  const isAdmin = !!me.data?.user.isAdmin;
  const conns = me.data?.connections ?? [];
  return (
    <div className="scrollbar-thin flex flex-1 items-center justify-center overflow-auto p-8">
      <div className="flex max-w-4xl flex-col items-center gap-12 md:flex-row">
        <Artwork />
        <div className="max-w-md">
          <h1 className="text-[28px] font-semibold tracking-tight">Welcome to MongoAdmin</h1>
          <p className="mt-1 text-[14px] text-fg-muted">
            {conns.length ? "Pick a connection to start exploring your data." : isAdmin ? "To get started, add a connection to a MongoDB server." : "You don't have access to any connection yet. Ask an admin to give you access."}
          </p>
          {isAdmin && (
            <Link href="/admin/connections?new=1">
              <Button variant="primary" size="md" className="mt-5 h-10 px-4 text-[14px]"><Plus className="h-4 w-4" />Add new connection</Button>
            </Link>
          )}
          {me.isLoading && <Spinner className="mt-5" />}
          {conns.length > 0 && (
            <div className="mt-6 overflow-hidden rounded-lg border bg-panel">
              <p className="border-b bg-bg-subtle px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-fg-muted">Your connections</p>
              {conns.map((c) => (
                <Link key={c.id} href={`/c/${c.id}`} className="flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0 hover:bg-bg-muted" style={colorOf(c.color).rowStyle}>
                  <Server className="h-4 w-4 text-fg-muted" />
                  <span className="text-[14px]">{c.name}</span>
                  <span className="ml-auto text-[11px] text-fg-muted">{c.environment} · {c.role}</span>
                </Link>
              ))}
            </div>
          )}
          <div className="mt-6 rounded-lg border border-accent/30 bg-accent-soft p-4">
            <p className="text-[14px] font-semibold">Roles keep data safe</p>
            <p className="mt-1 text-[13px] text-fg-muted">Viewers can only read, editors can change documents, admins manage indexes and collections. Every change is written to the audit log.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Simple original illustration: stacked database discs with a leaf of data rows. */
function Artwork() {
  return (
    <svg width="260" height="220" viewBox="0 0 260 220" fill="none" aria-hidden className="shrink-0">
      <ellipse cx="110" cy="190" rx="90" ry="12" fill="var(--bg-muted)" />
      {[120, 80, 40].map((y, i) => (
        <g key={y}>
          <path d={`M40 ${y} v40 a70 18 0 0 0 140 0 v-40`} fill="var(--panel)" stroke="var(--fg)" strokeWidth="3" />
          <ellipse cx="110" cy={y} rx="70" ry="18" fill={i === 2 ? "var(--accent)" : "var(--panel)"} stroke="var(--fg)" strokeWidth="3" />
        </g>
      ))}
      <g transform="translate(160 70)">
        <rect width="86" height="104" rx="10" fill="var(--panel)" stroke="var(--fg)" strokeWidth="3" />
        {[22, 44, 66, 88].map((y, i) => (
          <g key={y}>
            <rect x="12" y={y - 8} width="18" height="8" rx="4" fill={i % 2 ? "#f59e0b" : "var(--accent)"} />
            <rect x="36" y={y - 8} width="38" height="8" rx="4" fill="var(--border-strong)" />
          </g>
        ))}
      </g>
    </svg>
  );
}
