"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Braces, Clock, Plus, Server, ShieldCheck, Users } from "lucide-react";
import { useMe } from "@/features/shell/use-me";
import { Spinner } from "@/components/ui/misc";
import { LeafMark } from "@/components/brand-mark";
import { colorOf } from "@/features/sidebar/connection-colors";
import { cn } from "@/lib/utils";

const ENV_TONE: Record<string, string> = {
  production: "bg-danger-soft text-danger",
  staging: "bg-[color-mix(in_srgb,#d97706_14%,var(--panel))] text-[#b45309] dark:text-[#fbbf24]",
  development: "bg-accent-soft text-accent",
};

/** Welcome screen: centred hero, connection list and quick links. */
export default function Welcome() {
  const me = useMe();
  const isAdmin = !!me.data?.user.isAdmin;
  const conns = me.data?.connections ?? [];

  return (
    <div className="scrollbar-thin relative flex flex-1 items-center justify-center overflow-auto px-6 py-12">
      {/* soft accent glow behind the hero */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-80" style={{ background: "radial-gradient(60% 100% at 50% 0%, var(--accent-soft), transparent 70%)" }} />

      <div className="relative w-full max-w-[520px]">
        <div className="flex items-center gap-3.5">
          <LeafMark className="h-11 w-11 shrink-0 text-accent" />
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold leading-tight tracking-tight">Welcome to Mongo Admin</h1>
            <p className="mt-0.5 text-[13px] text-fg-muted">
              {conns.length ? "Pick a connection to start exploring your data." : isAdmin ? "Add a connection to a MongoDB server to get started." : "You don't have access to any connection yet. Ask an admin to give you access."}
            </p>
          </div>
        </div>

        {me.isLoading && <Spinner className="mx-auto mt-8" />}

        {(conns.length > 0 || isAdmin) && (
          <div className="mt-8 overflow-hidden rounded-xl border bg-panel shadow-sm">
            <div className="flex items-center justify-between border-b px-4 py-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">Connections</span>
              {isAdmin && (
                <Link href="/admin/connections?new=1" className="flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-accent hover:bg-accent-soft">
                  <Plus className="h-3.5 w-3.5" />New
                </Link>
              )}
            </div>
            {conns.map((c) => {
              const col = colorOf(c.color);
              return (
                <Link key={c.id} href={`/c/${c.id}`} className="group flex items-center gap-3 border-b px-4 py-3 transition-colors last:border-b-0 hover:bg-bg-subtle">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: col.hex ? `color-mix(in srgb, ${col.hex} 14%, var(--panel))` : "var(--bg-muted)", color: col.hex ?? "var(--fg-muted)" }}>
                    <Server className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{c.name}</span>
                  <span className={cn("rounded px-1.5 py-px text-[10.5px] font-medium capitalize", ENV_TONE[c.environment] ?? ENV_TONE.development)}>{c.environment}</span>
                  <span className="w-12 text-right text-[11px] capitalize text-fg-subtle">{c.role}</span>
                  <ArrowRight className="h-4 w-4 text-fg-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
                </Link>
              );
            })}
            {conns.length === 0 && <p className="px-4 py-6 text-center text-[12.5px] text-fg-muted">No connections yet.</p>}
          </div>
        )}

        <div className={cn("mt-4 grid gap-2", isAdmin ? "grid-cols-3" : "grid-cols-1")}>
          <Quick href="/queries" icon={<Braces className="h-4 w-4" />} label="My Queries" />
          {isAdmin && <Quick href="/admin/users" icon={<Users className="h-4 w-4" />} label="Users & roles" />}
          {isAdmin && <Quick href="/admin/audit" icon={<Clock className="h-4 w-4" />} label="Audit log" />}
        </div>

        <p className="mt-8 flex items-center justify-center gap-1.5 text-[11.5px] text-fg-subtle">
          <ShieldCheck className="h-3.5 w-3.5 text-accent" />Role-based access · every change is written to the audit log
        </p>
      </div>
    </div>
  );
}

function Quick({ href, icon, label }: { href: string; icon: ReactNode; label: string }) {
  return (
    <Link href={href} className="flex items-center justify-center gap-2 rounded-lg border bg-panel px-3 py-2.5 text-[12.5px] text-fg-muted transition-colors hover:border-accent/50 hover:text-accent">
      {icon}{label}
    </Link>
  );
}
