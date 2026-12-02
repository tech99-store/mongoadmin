"use client";
import { LeafMark } from "@/components/brand-mark";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

/** Window event asking the tree to open down to the current page. */
const REVEAL = "ma-reveal";
/** Until this time, tree nodes that mount (after their parent opens or the tree loads) also open themselves. */
let revealUntil = 0;
/** Open this node when a reveal is running: right away if mounted, or as soon as it mounts. */
function useRevealOpen(isActive: boolean, setOpen: (o: boolean) => void) {
  useEffect(() => {
    if (!isActive) return;
    if (Date.now() < revealUntil) setOpen(true);
    const on = () => setOpen(true);
    window.addEventListener(REVEAL, on);
    return () => window.removeEventListener(REVEAL, on);
  }, [isActive, setOpen]);
}
import {
  Activity, Braces, Columns2, Locate, Eraser, Trash2, ShieldAlert, ChevronsDownUp, Clock, Eye, Database, LogOut, Moon, MoreHorizontal, Plus, RefreshCw,
  Search, Server, Settings, Shield, Sun, Table2, Terminal, ChevronRight, Check,
  Bot, Sparkles,
  ChevronsUpDown,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn, formatBytes } from "@/lib/utils";
import { api } from "@/lib/api";
import { useMe, useTree, can, type Me } from "@/features/shell/use-me";
import { ACCENTS, HEX_RE, useTheme, type AccentKey } from "@/features/shell/theme";
import { Spinner } from "@/components/ui/misc";
import { CreateDatabaseDialog } from "./create-dialogs";
import { DangerDialog } from "@/features/danger/danger-dialog";
import { useSplitActions } from "@/features/split/split-store";
import { AI_TOGGLE } from "@/mcp/ui/chat-panel";
import { ConfirmDialog } from "@/components/ui/dialog";
import { colorOf } from "./connection-colors";

const ENV_DOT = { production: "bg-red-500", staging: "bg-amber-500", development: "bg-emerald-500" } as const;

/** Compass-style sidebar: app header, shortcuts, CONNECTIONS list with per-connection colour, db/collection tree. */
export function Sidebar() {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const [filter, setFilter] = useState("");
  const [collapseKey, setCollapseKey] = useState(0);
  const [menu, setMenu] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);
  const isAdmin = !!me.data?.user.isAdmin;
  const count = me.data?.connections.length ?? 0;
  // Typing stays instant; the tree filters at lower priority (React can interrupt it for the next key).
  const deferredFilter = useDeferredValue(filter.trim().toLowerCase());

  const treeRef = useRef<HTMLDivElement>(null);
  /** Open the tree down to the page that is open, then scroll to it and flash it. */
  function reveal() {
    setFilter("");
    revealUntil = Date.now() + 8000;
    window.dispatchEvent(new Event(REVEAL));
    let tries = 0;
    const find = () => {
      const root = treeRef.current;
      const deep = root?.querySelector<HTMLElement>("[data-current='deep']");
      // Levels open one after another (connection → its databases load → database → collection):
      // wait up to ~8 s for the exact row, then fall back to the nearest parent.
      if (!deep && tries++ < 80) { setTimeout(find, 100); return; }
      revealUntil = 0;
      const el = deep ?? root?.querySelector<HTMLElement>("[data-current]");
      if (!el) return;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.classList.remove("ma-flash");
      void el.offsetWidth; // restart the animation
      el.classList.add("ma-flash");
    };
    requestAnimationFrame(find);
  }

  async function logout() {
    await api("/api/auth/logout", { body: {} }).catch(() => undefined);
    router.replace("/login");
  }

  return (
    <aside className="flex w-[260px] shrink-0 flex-col border-r bg-sidebar">
      {/* App header: one slim bar, everything else as icon buttons */}
      <div className="flex h-10 shrink-0 items-center gap-0.5 border-b px-3">
        <Link href="/" className="mr-auto flex items-center gap-1.5">
          <LeafMark className="h-[18px] w-[18px] text-accent" />
          <span className="text-[13.5px] font-semibold tracking-tight">Mongo Admin</span>
        </Link>
      </div>

      {/* CONNECTIONS header */}
      <div className="px-3 pt-2.5">
        <div className="flex items-center gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-fg-muted">Connections</span>
          <span className="text-[11px] text-fg-subtle">{count}</span>
          <div className="relative ml-auto flex items-center gap-0.5">
            <IconBtn title="Show current item in the sidebar" onClick={reveal}><Locate className="h-3.5 w-3.5" /></IconBtn>
            <IconBtn title="Collapse all" onClick={() => setCollapseKey((k) => k + 1)}><ChevronsDownUp className="h-3.5 w-3.5" /></IconBtn>
            {isAdmin && <IconBtn title="Add new connection" onClick={() => router.push("/admin/connections?new=1")}><Plus className="h-4 w-4" /></IconBtn>}
            <IconBtn title="More" onClick={() => setMenu((m) => !m)}><MoreHorizontal className="h-4 w-4" /></IconBtn>
            {menu && (
              <div className="absolute right-0 top-7 z-20 w-44 rounded-md border bg-panel py-1 text-xs shadow-lg" onMouseLeave={() => setMenu(false)}>
                {isAdmin && <Link href="/admin/connections" className="block px-3 py-1.5 hover:bg-bg-muted">Manage connections</Link>}
                <button onClick={() => { setMenu(false); setConfirmOut(true); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-bg-muted"><LogOut className="h-3.5 w-3.5" />Sign out</button>
              </div>
            )}
          </div>
        </div>
        <div className="relative mt-1.5">
          <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search connections"
            className="h-7 w-full rounded-md border bg-panel pl-7 pr-2 text-[12.5px] placeholder:text-fg-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
          />
        </div>
      </div>

      <div ref={treeRef} className="scrollbar-thin mt-1.5 flex-1 overflow-auto pb-2">
        {me.isLoading && <Spinner className="m-3" />}
        {count === 0 && me.data && (
          <p className="px-4 py-3 text-xs text-fg-muted">
            No connections yet. {isAdmin ? <Link className="text-accent underline" href="/admin/connections?new=1">Add one</Link> : "Ask an admin for access."}
          </p>
        )}
        {me.data?.connections.map((c) => <ConnectionNode key={`${c.id}-${collapseKey}`} conn={c} filter={deferredFilter} />)}
      </div>

      {/* Footer: the signed-in user; everything else lives in its menu */}
      <UserMenu me={me.data} isAdmin={isAdmin} pathname={pathname} onSignOut={() => setConfirmOut(true)} />
      <ConfirmDialog open={confirmOut} onClose={() => setConfirmOut(false)} onConfirm={logout} title="Sign out?" message="You will need to sign in again to use MongoAdmin." confirmLabel="Sign out" />
    </aside>
  );
}

type MenuMe = Me | undefined;

/** Sidebar footer: the signed-in user; opens a menu with theme, colours, pages and sign out (like the TestSeries admin). */
function UserMenu({ me, isAdmin, pathname, onSignOut }: { me: MenuMe; isAdmin: boolean; pathname: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { dark, setDark } = useTheme();
  const pending = useQuery({ queryKey: ["security"], queryFn: () => api<{ pending: number }>("/api/admin/security"), refetchInterval: 30_000, enabled: isAdmin }).data?.pending ?? 0;
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  // Close after navigating somewhere from the menu.
  useEffect(() => { setOpen(false); }, [pathname]);

  const name = me?.user.name || me?.user.email || "…";
  const role = me?.user.isSuperAdmin ? "Super admin" : me?.user.isAdmin ? "Admin" : "Member";
  const avatar = (size: string) => (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-accent font-semibold uppercase text-accent-fg", size)}>{name.slice(0, 1)}</span>
  );
  const item = (href: string | null, icon: React.ReactNode, label: string, extra?: React.ReactNode, onClick?: () => void) => {
    const active = href !== null && (href === "/" ? pathname === "/" : pathname.startsWith(href));
    const cls = cn("flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors", active ? "bg-accent-soft font-medium text-accent" : "text-fg-muted hover:bg-bg-muted hover:text-fg");
    return href ? (
      <Link key={label} href={href} className={cls}>{icon}<span className="flex-1">{label}</span>{extra}</Link>
    ) : (
      <button key={label} onClick={() => { setOpen(false); onClick?.(); }} className={cls}>{icon}<span className="flex-1">{label}</span>{extra}</button>
    );
  };
  const ic = "h-3.5 w-3.5 shrink-0";

  return (
    <div ref={ref} className="relative border-t p-2">
      {open && (
        <div className="ma-pop absolute bottom-full left-2 right-2 z-50 mb-1.5 overflow-hidden rounded-lg border bg-panel shadow-[0_8px_30px_rgba(0,0,0,0.12)]">
          <div className="flex items-center gap-2.5 px-3 py-2.5">
            {avatar("h-8 w-8 text-[12px]")}
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[13px] font-medium">{me?.user.name || role}</p>
              <p className="truncate text-[11.5px] text-fg-subtle">{me?.user.email} · {role}</p>
            </div>
          </div>

          <div className="space-y-2.5 border-t px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-fg-muted">Theme</span>
              <div className="flex items-center rounded-md bg-bg-muted p-0.5" role="radiogroup" aria-label="Theme">
                {([[false, "Light", Sun], [true, "Dark", Moon]] as const).map(([d, label, Icon]) => (
                  <button key={label} role="radio" aria-checked={dark === d} onClick={() => setDark(d)} className={cn("flex h-6 items-center gap-1 rounded px-2 text-[11.5px] transition-colors", dark === d ? "bg-panel text-fg shadow-sm" : "text-fg-subtle hover:text-fg")}>
                    <Icon className="h-3 w-3" />{label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="mb-1.5 block text-[12px] text-fg-muted">Colour</span>
              <AccentSwatches />
            </div>
          </div>

          <div className="border-t p-1">
            {item(null, <Sparkles className={ic} />, "Ask AI", <kbd className="text-[10px] text-fg-subtle">chat</kbd>, () => window.dispatchEvent(new Event(AI_TOGGLE)))}
            {item("/queries", <Braces className={ic} />, "My Queries")}
            {item("/ai", <Bot className={ic} />, "AI models & MCP")}
          </div>
          {isAdmin && (
            <div className="border-t p-1">
              {item("/admin/users", <Shield className={ic} />, "Users & roles")}
              {item("/admin/audit", <Clock className={ic} />, "Audit log")}
              {item("/admin/security", <ShieldAlert className={ic} />, "Security & approvals", pending > 0 ? <span className="rounded-full bg-danger px-1.5 text-[10px] font-bold text-white">{pending > 9 ? "9+" : pending}</span> : undefined)}
              {item("/admin/connections", <Settings className={ic} />, "Connections")}
            </div>
          )}
          <div className="border-t p-1">
            <button onClick={() => { setOpen(false); onSignOut(); }} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-[12.5px] text-fg-muted transition-colors hover:bg-danger-soft hover:text-danger">
              <LogOut className={ic} />Sign out
            </button>
          </div>
        </div>
      )}
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-bg-muted", open && "bg-bg-muted")}>
        <span className="relative">
          {avatar("h-7 w-7 text-[11px]")}
          {isAdmin && pending > 0 && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-sidebar bg-danger" title={`${pending} waiting for approval`} />}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[13px] font-medium">{name}</span>
          <span className="block truncate text-[11px] text-fg-subtle">{role}</span>
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-fg-subtle" />
      </button>
    </div>
  );
}

/** App accent colour: presets plus a custom colour (picker or hex). */
function AccentSwatches() {
  const { dark, accent, setAccent } = useTheme();
  const isCustom = accent.startsWith("#");
  const [customOpen, setCustomOpen] = useState(false);
  const [hex, setHex] = useState(isCustom ? accent : "");
  return (
    <>
            <div className="grid grid-cols-5 gap-2">
              {(Object.entries(ACCENTS) as [AccentKey, (typeof ACCENTS)[AccentKey]][]).map(([k, c]) => (
                <button
                  key={k}
                  title={c.label}
                  aria-label={c.label}
                  aria-pressed={accent === k}
                  onClick={() => { setAccent(k); setCustomOpen(false); }}
                  style={{ backgroundColor: dark ? c.dark : c.light }}
                  className={cn("flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110", accent === k && "ring-2 ring-fg/70 ring-offset-2 ring-offset-panel")}
                >
                  {accent === k && <Check className={cn("h-3.5 w-3.5", dark ? "text-[#0b1220]" : "text-white")} strokeWidth={3} />}
                </button>
              ))}
              <button
                title="Custom colour"
                aria-label="Custom colour"
                aria-pressed={isCustom}
                onClick={() => setCustomOpen((o) => !o)}
                style={isCustom ? { backgroundColor: accent } : { background: "conic-gradient(#ef4444,#f59e0b,#22c55e,#06b6d4,#6366f1,#d946ef,#ef4444)" }}
                className={cn("flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110", (isCustom || customOpen) && "ring-2 ring-fg/70 ring-offset-2 ring-offset-panel")}
              >
                {isCustom ? <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} /> : <Plus className="h-3.5 w-3.5 text-white drop-shadow" strokeWidth={3} />}
              </button>
            </div>
            {customOpen && (
              <div className="mt-3 flex items-center gap-2 rounded-md border bg-bg-subtle p-1.5">
                <label className="relative h-7 w-7 shrink-0 cursor-pointer overflow-hidden rounded-md border" style={{ backgroundColor: HEX_RE.test(hex) ? hex : "transparent" }} title="Pick a colour">
                  <input type="color" value={HEX_RE.test(hex) ? hex : "#115e59"} onChange={(e) => { setHex(e.target.value); setAccent(e.target.value as `#${string}`); }} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
                </label>
                <input
                  value={hex}
                  onChange={(e) => { let v = e.target.value.trim(); if (v && !v.startsWith("#")) v = "#" + v; setHex(v); if (HEX_RE.test(v)) setAccent(v as `#${string}`); }}
                  placeholder="#115e59"
                  maxLength={7}
                  spellCheck={false}
                  aria-label="Hex colour"
                  className={cn("h-7 min-w-0 flex-1 rounded border bg-panel px-2 font-mono text-[12px] uppercase outline-none focus:border-accent", hex && !HEX_RE.test(hex) && "border-danger")}
                />
              </div>
            )}
    </>
  );
}

/** ⋯ menu on a database / collection row: Refresh for everyone; Wipe / Delete only with permission. */
function RowMenu({ label, kind, canDestroy, onRefresh, onDanger }: { label: string; kind: "database" | "collection" | "view"; canDestroy: boolean; onRefresh: () => void; onDanger: (a: "wipe" | "drop") => void }) {
  const [open, setOpen] = useState(false);
  const pick = (fn: () => void) => () => { setOpen(false); fn(); };
  return (
    <>
      <button
        aria-label={`${label} actions`}
        onClick={() => setOpen((m) => !m)}
        className={cn("shrink-0 rounded p-0.5 text-fg-muted hover:bg-bg-muted hover:text-fg", open ? "visible bg-bg-muted" : "invisible group-hover/db:visible")}
      >
        <MoreHorizontal className="h-3.5 w-3.5" />
      </button>
      {open && (
        <>
          <span className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="ma-pop absolute right-1 top-full z-50 mt-0.5 w-44 overflow-hidden rounded-md border bg-panel py-1 text-[12.5px] font-normal text-fg shadow-lg">
            <button onClick={pick(onRefresh)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-bg-muted"><RefreshCw className="h-3.5 w-3.5 text-fg-muted" />Refresh</button>
            {canDestroy && (
              <>
                <div className="my-1 border-t" />
                {kind !== "view" && <button onClick={pick(() => onDanger("wipe"))} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-danger hover:bg-danger-soft"><Eraser className="h-3.5 w-3.5" />Wipe data</button>}
                <button onClick={pick(() => onDanger("drop"))} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-danger hover:bg-danger-soft"><Trash2 className="h-3.5 w-3.5" />Delete {kind}</button>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}

function IconBtn({ children, title, onClick }: { children: React.ReactNode; title: string; onClick: () => void }) {
  return <button title={title} onClick={onClick} className="rounded p-1 text-fg-muted hover:bg-bg-muted hover:text-fg">{children}</button>;
}

function Caret({ open }: { open: boolean }) {
  return <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 text-fg-subtle transition-transform duration-150", open && "rotate-90")} />;
}

function ConnectionNode({ conn, filter }: { conn: Me["connections"][number]; filter: string }) {
  const params = useParams<{ cid?: string; db?: string; coll?: string }>();
  const active = params.cid === conn.id;
  const [open, setOpen] = useState(active);
  const tree = useTree(open ? conn.id : undefined);
  const qc = useQueryClient();
  const [createDb, setCreateDb] = useState(false);
  const color = colorOf(conn.color);
  useRevealOpen(active, setOpen);

  const nameMatch = conn.name.toLowerCase().includes(filter);
  const dbs = useMemo(() => {
    const list = tree.data?.databases ?? [];
    if (!filter || nameMatch) return list;
    return list
      .map((d) => (d.name.toLowerCase().includes(filter) ? d : { ...d, collections: d.collections.filter((c) => c.name.toLowerCase().includes(filter)) }))
      .filter((d) => d.name.toLowerCase().includes(filter) || d.collections.length > 0);
  }, [tree.data, filter, nameMatch]);
  if (filter && !nameMatch && open && dbs.length === 0 && !tree.isLoading) return null;
  if (filter && !nameMatch && !open) return null;

  return (
    <div>
      <div data-current={active ? (params.db ? "conn" : "deep") : undefined} style={color.rowStyle} className={cn("group flex h-7 items-center gap-1 pl-1.5 pr-1.5", active && !params.db && !color.hex && "bg-accent-soft")}>
        <button onClick={() => setOpen((o) => !o)} className="flex h-5 w-4 items-center justify-center" aria-label={open ? "Collapse" : "Expand"}><Caret open={open} /></button>
        <Link href={`/c/${conn.id}`} onClick={() => setOpen(true)} className="flex min-w-0 flex-1 items-center gap-1.5" title={`${conn.hostLabel} · ${conn.environment} · role: ${conn.role}`}>
          <Server className="h-3.5 w-3.5 shrink-0 text-fg-muted" />
          <span className="truncate text-[13px] font-medium">{conn.name}</span>
          <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", ENV_DOT[conn.environment])} title={conn.environment} />
        </Link>
        <div className="hidden items-center gap-0.5 group-hover:flex">
          <Link href={`/c/${conn.id}/shell`} title="Open shell" className="rounded p-1 text-fg-muted hover:bg-bg-muted hover:text-fg"><Terminal className="h-3.5 w-3.5" /></Link>
          <Link href={`/c/${conn.id}/performance`} title="Performance" className="rounded p-1 text-fg-muted hover:bg-bg-muted hover:text-fg"><Activity className="h-3.5 w-3.5" /></Link>
          <button title="Refresh" onClick={() => { setOpen(true); void qc.invalidateQueries({ queryKey: ["tree", conn.id] }); }} className="rounded p-1 text-fg-muted hover:bg-bg-muted hover:text-fg"><RefreshCw className={cn("h-3.5 w-3.5", tree.isFetching && "animate-spin")} /></button>
          {can(conn.role, "admin") && <button title="Create database" onClick={() => setCreateDb(true)} className="rounded p-1 text-fg-muted hover:bg-bg-muted hover:text-fg"><Plus className="h-3.5 w-3.5" /></button>}
        </div>
      </div>
      {open && (
        <div className="pb-1">
          {tree.isLoading && <Spinner className="my-1 ml-8 h-3.5 w-3.5" />}
          {tree.error && <p className="px-8 py-1 text-[11px] text-danger">{(tree.error as Error).message}</p>}
          {dbs.map((d) => <DbNode key={d.name} cid={conn.id} db={d} forceOpen={!!filter && !nameMatch} activeDb={active ? params.db : undefined} activeColl={params.coll} />)}
        </div>
      )}
      <CreateDatabaseDialog open={createDb} onClose={() => setCreateDb(false)} cid={conn.id} />
    </div>
  );
}

const SHOW = 200;

const DbNode = memo(function DbNode({ cid, db, forceOpen, activeDb, activeColl }: { cid: string; db: { name: string; sizeOnDisk: number; canDestroy?: boolean; collections: { name: string; type: string }[] }; forceOpen: boolean; activeDb?: string; activeColl?: string }) {
  const isActive = activeDb !== undefined && decodeURIComponent(activeDb) === db.name;
  const [open, setOpen] = useState(isActive);
  const show = open || forceOpen;
  const enc = encodeURIComponent;
  const qc = useQueryClient();
  const [danger, setDanger] = useState<{ action: "wipe" | "drop"; coll?: string } | null>(null);
  const split = useSplitActions();
  // Databases with thousands of collections: render the first rows, more on request (the open one is always shown).
  const [limit, setLimit] = useState(SHOW);
  const activeName = isActive && activeColl !== undefined ? decodeURIComponent(activeColl) : undefined;
  const colls = useMemo(() => {
    const head = db.collections.slice(0, limit);
    const cur = activeName !== undefined && !head.some((c) => c.name === activeName) ? db.collections.find((c) => c.name === activeName) : undefined;
    return cur ? [...head, cur] : head;
  }, [db.collections, limit, activeName]);
  const router = useRouter();
  useRevealOpen(isActive, setOpen);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["tree", cid] });
    void qc.invalidateQueries({ queryKey: ["dbstats", cid, db.name] });
    void qc.invalidateQueries({ queryKey: ["collstats", cid, db.name] });
  };
  return (
    <div>
      <div data-current={isActive ? (activeColl ? "db" : "deep") : undefined} className={cn("group/db relative flex h-7 items-center gap-1 pl-5 pr-1", isActive && !activeColl ? "bg-accent-soft text-accent" : "hover:bg-bg-muted")}>
        <button onClick={() => setOpen((o) => !o)} className="flex h-5 w-4 items-center justify-center"><Caret open={show} /></button>
        <Link href={`/c/${cid}/${enc(db.name)}`} onClick={() => setOpen(true)} className="flex min-w-0 flex-1 items-center gap-1.5" title={`${db.name} · ${formatBytes(db.sizeOnDisk)}`}>
          <Database className="h-3.5 w-3.5 shrink-0 text-fg-muted" />
          <span className="truncate text-[13px]">{db.name}</span>
        </Link>
        <RowMenu label={db.name} kind="database" canDestroy={!!db.canDestroy} onRefresh={refresh} onDanger={(action) => setDanger({ action })} />
      </div>
      {danger && <DangerDialog cid={cid} db={db.name} coll={danger.coll} action={danger.action} onClose={() => setDanger(null)} />}
      {show && (
        <div>
          {colls.map((c) => {
            const on = isActive && activeColl !== undefined && decodeURIComponent(activeColl) === c.name;
            return (
              <div key={c.name} data-current={on ? "deep" : undefined} className={cn("group/db relative flex h-7 items-center pr-1 text-[13px]", on ? "bg-accent-soft font-medium text-accent" : "text-fg hover:bg-bg-muted")}>
                <Link href={`/c/${cid}/${enc(db.name)}/${enc(c.name)}`} className="flex h-full min-w-0 flex-1 items-center gap-1.5 pl-[50px]">
                  {c.type === "view" ? <Eye className="h-3.5 w-3.5 shrink-0 text-fg-muted" /> : <Table2 className="h-3.5 w-3.5 shrink-0 text-fg-muted" />}
                  <span className="truncate">{c.name}</span>
                </Link>
                <button
                  title={activeColl !== undefined ? "Open side by side in this tab" : "Open (then use this button on others to compare side by side)"}
                  aria-label={`Open ${c.name} side by side`}
                  onClick={() => (activeColl !== undefined ? split.open({ cid, db: db.name, coll: c.name }) : router.push(`/c/${cid}/${enc(db.name)}/${enc(c.name)}`))}
                  className="invisible shrink-0 rounded p-0.5 text-fg-muted hover:bg-bg-muted hover:text-fg group-hover/db:visible"
                >
                  <Columns2 className="h-3.5 w-3.5" />
                </button>
                <RowMenu
                  label={c.name}
                  kind={c.type === "view" ? "view" : "collection"}
                  canDestroy={!!db.canDestroy && !c.name.startsWith("system.")}
                  onRefresh={() => {
                    void qc.invalidateQueries({ queryKey: ["tree", cid] });
                    for (const k of ["docs", "count", "collstats", "schema", "indexes"]) void qc.invalidateQueries({ queryKey: [k, cid, db.name, c.name] });
                  }}
                  onDanger={(action) => setDanger({ action, coll: c.name })}
                />
              </div>
            );
          })}
          {db.collections.length > limit && (
            <button onClick={() => setLimit((n) => n + SHOW * 2)} className="h-7 pl-[50px] text-[11.5px] text-accent hover:underline">
              Show {Math.min(SHOW * 2, db.collections.length - limit)} more of {db.collections.length - limit}
            </button>
          )}
          {db.collections.length === 0 && <p className="py-1 pl-[50px] text-[11px] text-fg-subtle">No collections</p>}
        </div>
      )}
    </div>
  );
});
