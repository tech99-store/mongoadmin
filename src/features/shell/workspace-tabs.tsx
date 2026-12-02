"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, Home, Plus, Shield, Sparkles, Table2, Terminal, X, Database, Server, Braces, Columns2 } from "lucide-react";
import { AI_STATE, AI_TOGGLE } from "@/mcp/ui/chat-panel";
import { cn } from "@/lib/utils";
import { useMe } from "./use-me";
import { useSplit } from "@/features/split/split-store";

interface Tab { path: string; title: string; subtitle?: string; kind: "welcome" | "conn" | "db" | "coll" | "perf" | "shell" | "admin" | "queries" }

const KEY = "ma-tabs";

function describe(path: string, connName: (id: string) => string | undefined): Tab | null {
  const seg = path.split("/").filter(Boolean).map(decodeURIComponent);
  if (seg.length === 0) return { path: "/", title: "Welcome", kind: "welcome" };
  if (seg[0] === "queries") return { path, title: "My Queries", kind: "queries" };
  if (seg[0] === "ai") return { path, title: "AI", kind: "admin" };
  if (seg[0] === "admin") return { path, title: seg[1] === "users" ? "Users & roles" : seg[1] === "audit" ? "Audit log" : "Connections", kind: "admin" };
  if (seg[0] !== "c" || !seg[1]) return null;
  const conn = connName(seg[1]) ?? "…";
  if (seg[2] === "performance") return { path, title: "Performance", subtitle: conn, kind: "perf" };
  if (seg[2] === "shell") return { path, title: "Shell", subtitle: conn, kind: "shell" };
  if (seg.length === 2) return { path, title: conn, subtitle: "Databases", kind: "conn" };
  if (seg.length === 3) return { path, title: seg[2], subtitle: conn, kind: "db" };
  return { path, title: seg[3], subtitle: `${conn} · ${seg[2]}`, kind: "coll" };
}

const ICON: Record<Tab["kind"], React.ReactNode> = {
  welcome: <Home className="h-3.5 w-3.5" />, conn: <Server className="h-3.5 w-3.5" />, db: <Database className="h-3.5 w-3.5" />,
  coll: <Table2 className="h-3.5 w-3.5" />, perf: <Activity className="h-3.5 w-3.5" />, shell: <Terminal className="h-3.5 w-3.5" />,
  admin: <Shield className="h-3.5 w-3.5" />, queries: <Braces className="h-3.5 w-3.5" />,
};

/** Compass-style workspace tabs: every opened collection/page stays as a tab until closed. */
export function WorkspaceTabs() {
  const pathname = usePathname();
  const sp = useSearchParams();
  const router = useRouter();
  const me = useMe();
  const [tabs, setTabs] = useState<Tab[]>([]);
  const split = useSplit();
  const connName = (id: string) => me.data?.connections.find((c) => c.id === id)?.name;
  const current = pathname;

  useEffect(() => {
    try { setTabs(JSON.parse(sessionStorage.getItem(KEY) ?? "[]")); } catch {}
  }, []);

  // Open (or refresh the title of) the tab for the current page.
  useEffect(() => {
    const t = describe(current, connName);
    if (!t) return;
    setTabs((prev) => {
      const i = prev.findIndex((x) => x.path === t.path);
      const next = i >= 0 ? prev.map((x, j) => (j === i ? t : x)) : [...prev, t];
      try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch {}
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, me.data]);

  function close(path: string, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const i = tabs.findIndex((t) => t.path === path);
    let next = tabs.filter((t) => t.path !== path);
    split.forget(path);
    // There is always at least one tab: closing the last one leaves a fresh Welcome tab.
    if (next.length === 0) next = [{ path: "/", title: "Welcome", kind: "welcome" }];
    setTabs(next);
    try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch {}
    if (path === current || !next.some((t) => t.path === current)) router.push(next[Math.min(i, next.length - 1)]?.path ?? "/");
  }

  const query = sp.toString();
  return (
    <div className="flex h-10 shrink-0 items-stretch border-b bg-bg-subtle">
    <div className="scrollbar-thin flex min-w-0 flex-1 items-stretch overflow-x-auto pl-1">
      {tabs.map((t) => {
        const active = t.path === current;
        return (
          <Link
            key={t.path}
            href={active && query ? `${t.path}?${query}` : t.path}
            title={t.subtitle ? `${t.subtitle} › ${t.title}` : t.title}
            className={cn(
              "group relative -mb-px flex min-w-0 max-w-[220px] shrink-0 items-center gap-1.5 border-x border-transparent pl-3 pr-1.5 text-[12.5px] transition-colors",
              active ? "border-border bg-bg text-fg" : "text-fg-muted hover:bg-bg-muted hover:text-fg",
            )}
          >
            {active && <span className="absolute inset-x-0 top-0 h-[2px] bg-accent" />}
            <span className={cn("shrink-0", active ? "text-accent" : "text-fg-subtle")}>{ICON[t.kind]}</span>
            <span className={cn("truncate", active && "font-medium")}>{t.title}</span>
            {t.subtitle && <span className="hidden truncate text-[11px] text-fg-subtle xl:inline">{t.subtitle.split(" · ").at(-1)}</span>}
            {split.countFor(t.path) > 0 && (
              <span title={`${split.countFor(t.path)} more side by side`} className="flex h-4 shrink-0 items-center gap-0.5 rounded bg-bg-muted px-1 text-[10px] tabular-nums text-fg-muted">
                <Columns2 className="h-2.5 w-2.5" />+{split.countFor(t.path)}
              </span>
            )}
            <button
              onClick={(e) => close(t.path, e)}
              className={cn("ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-fg-subtle hover:bg-bg-muted hover:text-fg", active ? "opacity-100" : "opacity-0 group-hover:opacity-100")}
              aria-label="Close tab"
            >
              <X className="h-3 w-3" />
            </button>
          </Link>
        );
      })}
      <Link href="/" className="my-auto ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-bg-muted hover:text-fg" title="New tab">
        <Plus className="h-4 w-4" />
      </Link>
    </div>
      <AiButton />
    </div>
  );
}

/** Always-visible chat toggle at the right end of the tab bar (also ⌘I / Ctrl+I). */
function AiButton() {
  const [open, setOpen] = useState(false);
  const [mac, setMac] = useState(true);
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
    try { setOpen(sessionStorage.getItem("ma-ai-open") === "1"); } catch {}
    const on = (e: Event) => setOpen((e as CustomEvent<boolean>).detail);
    window.addEventListener(AI_STATE, on);
    return () => window.removeEventListener(AI_STATE, on);
  }, []);
  return (
    <div className="flex shrink-0 items-center border-l px-2">
      <button
        onClick={() => window.dispatchEvent(new Event(AI_TOGGLE))}
        aria-pressed={open}
        title={`${open ? "Close" : "Ask AI about your data"} (${mac ? "⌘" : "Ctrl+"}I)`}
        className={cn(
          "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-medium transition-colors",
          open ? "bg-accent text-accent-fg" : "text-accent hover:bg-accent-soft",
        )}
      >
        <Sparkles className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Ask AI</span>
        <kbd className={cn("hidden rounded px-1 font-sans text-[10px] lg:inline", open ? "bg-white/20" : "bg-bg-muted text-fg-subtle")}>{mac ? "⌘I" : "Ctrl I"}</kbd>
      </button>
    </div>
  );
}
