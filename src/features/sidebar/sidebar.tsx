"use client";
import { LeafMark } from "@/components/brand-mark";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

/** Window event asking the tree to open down to the current page. */
const REVEAL = "ma-reveal";
import {
  Activity, Braces, Columns2, Locate, Eraser, Trash2, ShieldAlert, ChevronsDownUp, Clock, Eye, Database, LogOut, Moon, MoreHorizontal, Plus, RefreshCw,
  Search, Server, Settings, Shield, Sun, Table2, Terminal, ChevronRight, Palette, Check,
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
    window.dispatchEvent(new Event(REVEAL));
    let tries = 0;
    const find = () => {
      const root = treeRef.current;
      const deep = root?.querySelector<HTMLElement>("[data-current='deep']");
      // Tree levels load lazily: wait up to ~2 s for the exact row, then fall back to its parent.
      if (!deep && tries++ < 20) { setTimeout(find, 100); return; }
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

      {/* Footer: quick actions, then the signed-in user */}
      <div className="border-t">
        <div className="mx-2 mt-2 grid auto-cols-fr grid-flow-col gap-0.5 rounded-lg bg-bg-muted p-0.5">
          <HeadIcon href="/queries" title="My Queries" active={pathname === "/queries"}><Braces className="h-[15px] w-[15px]" /></HeadIcon>
          {isAdmin && <HeadIcon href="/admin/users" title="Users & roles" active={pathname.startsWith("/admin/users")}><Shield className="h-[15px] w-[15px]" /></HeadIcon>}
          {isAdmin && <HeadIcon href="/admin/audit" title="Audit log" active={pathname.startsWith("/admin/audit")}><Clock className="h-[15px] w-[15px]" /></HeadIcon>}
          {isAdmin && <SecurityIcon active={pathname.startsWith("/admin/security")} />}
          {isAdmin && <HeadIcon href="/admin/connections" title="Settings" active={pathname.startsWith("/admin/connections")}><Settings className="h-[15px] w-[15px]" /></HeadIcon>}
          <AppearanceButton />
        </div>
        <div className="flex items-center gap-2 px-3 pb-2.5 pt-2 text-xs">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold uppercase text-accent-fg">{(me.data?.user.name || me.data?.user.email || "?").slice(0, 1)}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{me.data?.user.name || me.data?.user.email}</p>
            <p className="truncate text-[11px] text-fg-subtle">{me.data?.user.isSuperAdmin ? "Super admin" : me.data?.user.isAdmin ? "Admin" : "Member"}</p>
          </div>
          <button onClick={() => setConfirmOut(true)} className="rounded p-1 text-fg-muted hover:bg-bg-muted" title="Sign out"><LogOut className="h-3.5 w-3.5" /></button>
        </div>
      </div>
      <ConfirmDialog open={confirmOut} onClose={() => setConfirmOut(false)} onConfirm={logout} title="Sign out?" message="You will need to sign in again to use MongoAdmin." confirmLabel="Sign out" />
    </aside>
  );
}

/** Footer icon button with a small styled tooltip shown above it on hover/focus. */
function HeadIcon({ href, title, onClick, active, children }: { href?: string; title: string; onClick?: () => void; active?: boolean; children: React.ReactNode }) {
  const cls = cn("flex h-7 w-full items-center justify-center rounded-md transition-colors", active ? "bg-panel text-accent shadow-sm" : "text-fg-muted hover:bg-panel/70 hover:text-fg");
  const tip = (
    <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-fg px-2 py-1 text-[11px] font-medium text-bg opacity-0 shadow-lg transition-opacity delay-150 duration-100 group-hover/tip:opacity-100 group-has-[:focus-visible]/tip:opacity-100">
      {title}
      <span className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-fg" />
    </span>
  );
  return (
    <div className="group/tip relative flex min-w-0 flex-1">
      {href ? <Link href={href} aria-label={title} className={cls}>{children}</Link> : <button aria-label={title} onClick={onClick} className={cls}>{children}</button>}
      {tip}
    </div>
  );
}

/** Security & approvals, with a count of requests waiting for an admin. */
function SecurityIcon({ active }: { active: boolean }) {
  const q = useQuery({ queryKey: ["security"], queryFn: () => api<{ pending: number }>("/api/admin/security"), refetchInterval: 30_000 });
  const n = q.data?.pending ?? 0;
  return (
    <HeadIcon href="/admin/security" title={n ? `Security · ${n} waiting` : "Security & approvals"} active={active}>
      <span className="relative">
        <ShieldAlert className="h-[15px] w-[15px]" />
        {n > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-danger px-0.5 text-[9px] font-bold leading-none text-white">{n > 9 ? "9+" : n}</span>}
      </span>
    </HeadIcon>
  );
}

/** Appearance popover: light/dark mode and the app's accent colour. */
function AppearanceButton() {
  const { dark, setDark, accent, setAccent } = useTheme();
  const [open, setOpen] = useState(false);
  const isCustom = accent.startsWith("#");
  const [customOpen, setCustomOpen] = useState(false);
  const [hex, setHex] = useState(isCustom ? accent : "");
  return (
    <div className="relative flex min-w-0">
      <HeadIcon title="Appearance" onClick={() => setOpen((o) => !o)} active={open}><Palette className="h-[15px] w-[15px]" /></HeadIcon>
      {open && (
        <>
          <span className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="ma-pop absolute bottom-full right-0 z-50 mb-2 w-60 rounded-lg border bg-panel p-3 shadow-xl">
            <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-fg-subtle">Mode</p>
            <div className="mb-3 grid grid-cols-2 gap-0.5 rounded-md bg-bg-muted p-0.5">
              {([[false, "Light", <Sun key="s" className="h-3.5 w-3.5" />], [true, "Dark", <Moon key="m" className="h-3.5 w-3.5" />]] as const).map(([d, label, icon]) => (
                <button key={label} onClick={() => setDark(d)} className={cn("flex h-7 items-center justify-center gap-1.5 rounded text-[12px] transition-colors", dark === d ? "bg-panel font-medium text-fg shadow-sm" : "text-fg-muted hover:text-fg")}>
                  {icon}{label}
                </button>
              ))}
            </div>
            <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-fg-subtle">Theme colour</p>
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
            <p className="mt-2.5 text-[11px] text-fg-subtle">Saved in this browser. Connection colours stay as set per connection.</p>
          </div>
        </>
      )}
    </div>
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
  useEffect(() => {
    const on = () => { if (active) setOpen(true); };
    window.addEventListener(REVEAL, on);
    return () => window.removeEventListener(REVEAL, on);
  }, [active]);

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
  useEffect(() => {
    const on = () => { if (isActive) setOpen(true); };
    window.addEventListener(REVEAL, on);
    return () => window.removeEventListener(REVEAL, on);
  }, [isActive]);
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
