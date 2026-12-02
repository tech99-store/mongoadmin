"use client";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowUp, Check, ChevronRight, Database, Plus, Sparkles, Square, Wrench, X } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useMe } from "@/features/shell/use-me";
import { Picker } from "@/components/ui/picker";
import type { AiPolicy, Provider } from "./ai-settings";

/** Toggle from anywhere: window.dispatchEvent(new Event(AI_TOGGLE)). */
export const AI_TOGGLE = "ma-ai-toggle";
/** Fired with `detail: boolean` whenever the panel opens or closes (for the toggle button's state). */
export const AI_STATE = "ma-ai-state";
const DEFAULT_W = 400;
const MIN_W = 320;

type Ev =
  | { type: "tool"; name: string; input: unknown; ok: boolean; output: string }
  | { type: "confirm"; id: string; summary: string; state?: "done" | "cancelled" | "error"; result?: string }
  | { type: "text"; text: string }
  | { type: "error"; message: string };
interface Msg { role: "user" | "assistant"; text: string; events: Ev[] }
interface Ctx { connectionId?: string; db?: string; coll?: string }
/** One conversation. `ctx` null = follows the page you are on (until the first message pins it). */
interface Tab { id: string; title: string; msgs: Msg[]; ctx: Ctx | null; busy: boolean; input: string; pid?: string }

const TABS_KEY = "ma-ai-tabs";
const newTab = (): Tab => ({ id: Math.random().toString(36).slice(2, 10), title: "New chat", msgs: [], ctx: null, busy: false, input: "" });
const sameCtx = (a: Ctx, b: Ctx) => a.connectionId === b.connectionId && a.db === b.db && a.coll === b.coll;

function useContextFromPath(): Ctx {
  const seg = usePathname().split("/").filter(Boolean).map(decodeURIComponent);
  return useMemo(() => (seg[0] === "c" && seg[1] && !["shell", "performance"].includes(seg[2] ?? "")
    ? { connectionId: seg[1], db: seg[2], coll: seg[3] }
    : seg[0] === "c" && seg[1] ? { connectionId: seg[1] } : {}), [seg[0], seg[1], seg[2], seg[3]]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Side panel chat: ask about your data; the model reads it through the same tools as MCP. */
export function ChatPanel() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    try { const o = sessionStorage.getItem("ma-ai-open") === "1"; setOpen(o); if (o) setMounted(true); } catch {}
    const on = () => { setMounted(true); setOpen((o) => { try { sessionStorage.setItem("ma-ai-open", o ? "0" : "1"); } catch {} return !o; }); };
    // ⌘I / Ctrl+I toggles the chat from anywhere.
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "i") { e.preventDefault(); on(); } };
    window.addEventListener(AI_TOGGLE, on);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener(AI_TOGGLE, on); window.removeEventListener("keydown", key); };
  }, []);
  useEffect(() => { window.dispatchEvent(new CustomEvent(AI_STATE, { detail: open })); }, [open]);
  // Stays mounted (hidden) once opened, so answers keep streaming while the panel is closed.
  if (!mounted) return null;
  return <Chat hidden={!open} onClose={() => window.dispatchEvent(new Event(AI_TOGGLE))} />;
}

function Chat({ hidden, onClose }: { hidden: boolean; onClose: () => void }) {
  const me = useMe();
  const pageCtx = useContextFromPath();
  const provs = useQuery({ queryKey: ["ai-providers"], queryFn: () => api<{ providers: Provider[] }>("/api/ai/providers") });
  const pol = useQuery({ queryKey: ["ai-policy"], queryFn: () => api<{ policies: Record<string, AiPolicy> }>("/api/ai/policy") });

  // ----- tabs (kept for this browser tab) -----
  const [tabs, setTabs] = useState<Tab[]>(() => {
    try { const t = JSON.parse(sessionStorage.getItem(TABS_KEY) ?? "null") as Tab[] | null; if (t?.length) return t.map((x) => ({ ...x, busy: false })); } catch {}
    return [newTab()];
  });
  const [activeId, setActiveId] = useState(() => tabs[0].id);
  useEffect(() => { try { sessionStorage.setItem(TABS_KEY, JSON.stringify(tabs)); } catch {} }, [tabs]);
  const tab = tabs.find((t) => t.id === activeId) ?? tabs[0];
  const update = (id: string, fn: (t: Tab) => Tab) => setTabs((ts) => ts.map((t) => (t.id === id ? fn(t) : t)));
  const aborts = useRef(new Map<string, AbortController>());
  function addTab() { const t = newTab(); setTabs((ts) => [...ts, t]); setActiveId(t.id); }
  function closeTab(id: string) {
    aborts.current.get(id)?.abort();
    setTabs((ts) => {
      const i = ts.findIndex((t) => t.id === id);
      const rest = ts.filter((t) => t.id !== id);
      const next = rest.length ? rest : [newTab()];
      if (id === activeId) setActiveId(next[Math.min(i, next.length - 1)].id);
      return next;
    });
  }

  const ctx = tab.ctx ?? pageCtx;
  const policy: AiPolicy = ctx.connectionId ? (pol.data?.policies[ctx.connectionId] ?? "off") : "any";
  // Only models this connection allows (production: local models only).
  const usable = useMemo(() => (provs.data?.providers ?? []).filter((p) => policy === "any" || (policy === "local" && p.local)), [provs.data, policy]);
  const lastModel = () => { try { return localStorage.getItem("ma-ai-model") ?? ""; } catch { return ""; } };
  const model = usable.find((p) => p.id === (tab.pid ?? lastModel())) ?? usable[0];

  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [tab.msgs, activeId]);

  async function send(id: string, text: string) {
    const t = tabs.find((x) => x.id === id);
    if (!t || !text.trim() || !model || t.busy) return;
    const pinned = t.ctx ?? pageCtx;
    const history = t.msgs.map((m) => ({ role: m.role, content: m.text || m.events.map((e) => (e.type === "text" ? e.text : "")).join("\n").trim() || "(done)" }));
    const turns = [...history, { role: "user" as const, content: text.trim() }].slice(-30);
    update(id, (x) => ({
      ...x, ctx: pinned, busy: true, input: "", pid: model.id,
      title: x.msgs.length ? x.title : text.trim().slice(0, 28) + (text.trim().length > 28 ? "…" : ""),
      msgs: [...x.msgs, { role: "user", text: text.trim(), events: [] }, { role: "assistant", text: "", events: [] }],
    }));
    const ctl = new AbortController();
    aborts.current.set(id, ctl);
    const push = (e: Ev) => update(id, (x) => { const c = [...x.msgs]; const last = c.at(-1)!; c[c.length - 1] = { ...last, events: [...last.events, e] }; return { ...x, msgs: c }; });
    try {
      const res = await fetch("/api/ai/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ providerId: model.id, messages: turns, context: pinned }), signal: ctl.signal });
      if (!res.ok || !res.body) { const j = await res.json().catch(() => ({})); push({ type: "error", message: j.error ?? `Request failed (${res.status})` }); return; }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const e = JSON.parse(line) as Ev | { type: "done" };
          if (e.type !== "done") push(e);
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") push({ type: "error", message: (e as Error).message });
    } finally {
      update(id, (x) => ({ ...x, busy: false }));
      aborts.current.delete(id);
    }
  }

  async function decide(confirmId: string, run: boolean) {
    const mark = (patch: Partial<Extract<Ev, { type: "confirm" }>>) =>
      setTabs((ts) => ts.map((t) => ({ ...t, msgs: t.msgs.map((x) => ({ ...x, events: x.events.map((e) => (e.type === "confirm" && e.id === confirmId ? { ...e, ...patch } : e)) })) })));
    try {
      const r = await api<{ result?: unknown }>("/api/ai/confirm", { body: { id: confirmId, run } });
      mark({ state: run ? "done" : "cancelled", result: run ? JSON.stringify(r.result) : undefined });
    } catch (e) { mark({ state: "error", result: (e as Error).message }); }
  }

  const connName = (id?: string) => (id ? me.data?.connections.find((c) => c.id === id)?.name ?? "…" : undefined);
  const label = (c: Ctx) => (c.coll ? `${c.db} › ${c.coll}` : c.db ?? connName(c.connectionId) ?? "All connections");
  const isAdmin = !!me.data?.user.isAdmin;
  const canRepin = !!tab.ctx && !sameCtx(tab.ctx, pageCtx);

  // Width: drag the left edge (remembered in this browser; double-click resets).
  const [width, setWidth] = useState(() => { try { return Number(localStorage.getItem("ma-ai-w")) || DEFAULT_W; } catch { return DEFAULT_W; } });
  const saveWidth = (w: number) => { setWidth(w); try { localStorage.setItem("ma-ai-w", String(w)); } catch {} };
  function startResize(e: React.PointerEvent) {
    e.preventDefault();
    const aside = (e.currentTarget as HTMLElement).parentElement!;
    const startX = e.clientX, startW = aside.offsetWidth;
    const max = Math.max(MIN_W, window.innerWidth * 0.7);
    let w = startW, frame = 0;
    const move = (ev: PointerEvent) => {
      w = Math.round(Math.min(max, Math.max(MIN_W, startW + startX - ev.clientX)));
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; aside.style.width = `${w}px`; });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      cancelAnimationFrame(frame);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      saveWidth(w);
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  return (
    <aside style={{ width: Math.max(MIN_W, width) }} className={cn("relative max-w-[70vw] shrink-0 flex-col border-l bg-panel", hidden ? "hidden" : "flex")}>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize chat"
        title="Drag to resize · double-click to reset"
        onPointerDown={startResize}
        onDoubleClick={() => saveWidth(DEFAULT_W)}
        className="group absolute -left-[4px] top-0 z-20 h-full w-[8px] cursor-col-resize"
      >
        <span className="absolute inset-y-0 left-[3px] w-[2px] bg-transparent transition-colors delay-75 group-hover:bg-accent group-active:bg-accent" />
      </div>
      {/* One bar: conversation tabs, then new / settings / close. */}
      <div className="flex h-10 shrink-0 items-stretch border-b bg-bg-subtle">
        <div className="scrollbar-thin flex min-w-0 flex-1 items-stretch overflow-x-auto">
          {tabs.map((t) => {
            const on = t.id === tab.id;
            return (
              <div key={t.id} onClick={() => setActiveId(t.id)} title={t.ctx ? label(t.ctx) : "Follows the page you are on"}
                className={cn("group relative flex max-w-[180px] shrink-0 cursor-pointer items-center gap-1.5 border-r pl-3 pr-1.5 text-[12.5px]", on ? "bg-panel text-fg" : "text-fg-muted hover:bg-bg-muted hover:text-fg")}>
                {t.busy ? <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent" /> : <Sparkles className={cn("h-3.5 w-3.5 shrink-0", on ? "text-accent" : "text-fg-subtle")} />}
                <span className={cn("truncate", on && "font-medium")}>{t.title}</span>
                <button aria-label="Close chat" onClick={(e) => { e.stopPropagation(); closeTab(t.id); }} className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-bg-muted", on ? "opacity-100" : "opacity-0 group-hover:opacity-100")}><X className="h-3 w-3" /></button>
              </div>
            );
          })}
        </div>
        <div className="flex shrink-0 items-center gap-0.5 px-1.5">
          <button title="New chat" onClick={addTab} className="rounded p-1.5 text-fg-muted hover:bg-bg-muted hover:text-fg"><Plus className="h-4 w-4" /></button>
          <button title="Close (⌘I)" onClick={onClose} className="rounded p-1.5 text-fg-muted hover:bg-bg-muted hover:text-fg"><X className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="scrollbar-thin flex-1 overflow-auto px-3 py-3">
        {tab.msgs.length === 0 && (
          <div className="mt-6 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-accent" />
            <p className="mt-2 text-[13.5px] font-medium">Ask anything about your data</p>
            <p className="mx-auto mt-1 max-w-[280px] text-[12px] text-fg-muted">It reads with your permissions. Changes wait for your Confirm. Open more tabs to ask about other databases.</p>
            {usable.length > 0 && (
              <div className="mt-4 space-y-1.5">
                {(ctx.coll ? ["Describe this collection's fields", "How many documents were added in the last 7 days?", "Why could queries on this collection be slow?"] : ["What databases and collections do I have?", "Which collections are the biggest?"]).map((q) => (
                  <button key={q} onClick={() => send(tab.id, q)} className="block w-full rounded-md border px-3 py-2 text-left text-[12.5px] text-fg-muted hover:border-accent/50 hover:text-fg">{q}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {tab.msgs.map((m, i) => (
          <div key={i} className={cn("mb-3", m.role === "user" && "flex justify-end")}>
            {m.role === "user" ? (
              <div className="max-w-[85%] whitespace-pre-wrap rounded-lg bg-accent-soft px-3 py-2 text-[13px]">{m.text}</div>
            ) : (
              <div className="space-y-2 text-[13px]">
                {m.events.map((e, j) => <EventView key={j} e={e} onDecide={decide} />)}
                {tab.busy && i === tab.msgs.length - 1 && <p className="flex items-center gap-1.5 text-[12px] text-fg-subtle"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />Working…</p>}
              </div>
            )}
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <div className="border-t p-2.5">
        {provs.data && usable.length === 0 ? (
          <p className="rounded-md bg-bg-subtle px-3 py-2.5 text-[12px] text-fg-muted">
            {policy === "off" ? "AI is turned off for this connection." : policy === "local" ? "This connection allows only local / self-hosted models, and none is set up." : "No AI model is set up yet."}{" "}
            {isAdmin ? <Link href="/ai" className="text-accent underline">{policy === "any" ? "Set up a model" : "Change in AI settings"}</Link> : "Ask an admin."}
          </p>
        ) : (
          <div className="rounded-lg border bg-bg focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
            <div className="flex items-center gap-1 px-2 pt-2 text-[11px]">
              <span title={tab.ctx ? "This chat is about" : "Follows the page you are on"} className="flex min-w-0 items-center gap-1 rounded bg-bg-muted px-1.5 py-0.5 text-fg-muted">
                <Database className="h-3 w-3 shrink-0" /><span className="truncate">{label(ctx)}</span>
              </span>
              {canRepin && <button onClick={() => update(tab.id, (x) => ({ ...x, ctx: pageCtx }))} title={`Switch this chat to ${label(pageCtx)}`} className="shrink-0 rounded px-1.5 py-0.5 text-accent hover:bg-accent-soft">Use this page</button>}
            </div>
            <textarea
              key={tab.id}
              autoFocus
              value={tab.input}
              onChange={(e) => { const v = e.target.value; update(tab.id, (x) => ({ ...x, input: v })); }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(tab.id, tab.input); } }}
              rows={2}
              placeholder="Ask about your data…"
              className="block w-full resize-none bg-transparent px-3 pt-2 text-[13px] outline-none placeholder:text-fg-subtle"
            />
            <div className="flex items-center gap-2 px-2 pb-2">
              <div className="w-[190px]">
                {model && <Picker value={model.id} onChange={(v) => { update(tab.id, (x) => ({ ...x, pid: v })); try { localStorage.setItem("ma-ai-model", v); } catch {} }} options={usable.map((p) => ({ value: p.id, label: p.name, hint: p.local ? "local" : undefined }))} className="h-7" />}
              </div>
              {policy === "local" && <span className="text-[10.5px] text-fg-subtle" title="Admin rule for this connection">local only</span>}
              {tab.busy ? (
                <button title="Stop" onClick={() => aborts.current.get(tab.id)?.abort()} className="ml-auto flex h-7 w-7 items-center justify-center rounded-md bg-fg text-bg"><Square className="h-3 w-3" /></button>
              ) : (
                <button title="Send (Enter)" disabled={!tab.input.trim() || !model} onClick={() => send(tab.id, tab.input)} className="ml-auto flex h-7 w-7 items-center justify-center rounded-md bg-accent text-accent-fg disabled:opacity-40"><ArrowUp className="h-4 w-4" /></button>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

function EventView({ e, onDecide }: { e: Ev; onDecide: (id: string, run: boolean) => void }) {
  const [open, setOpen] = useState(false);
  if (e.type === "text") return <Markdown text={e.text} />;
  if (e.type === "error") return <p className="rounded-md bg-danger-soft px-3 py-2 text-[12.5px] text-danger">{e.message}</p>;
  if (e.type === "tool") {
    return (
      <div className="rounded-md border bg-bg-subtle text-[12px]">
        <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-fg-muted hover:text-fg">
          <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-90")} />
          <Wrench className="h-3 w-3" /><span className="font-mono">{e.name}</span>
          {!e.ok && <span className="ml-auto text-danger">failed</span>}
        </button>
        {open && (
          <div className="space-y-1.5 border-t px-2.5 py-2 font-mono text-[11px]">
            <pre className="scrollbar-thin max-h-40 overflow-auto whitespace-pre-wrap break-all text-fg-muted">{JSON.stringify(e.input, null, 2)}</pre>
            <pre className={cn("scrollbar-thin max-h-56 overflow-auto whitespace-pre-wrap break-all", e.ok ? "text-fg" : "text-danger")}>{e.output}</pre>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-[#d97706]/40 bg-[color-mix(in_srgb,#d97706_8%,var(--panel))] p-3">
      <p className="text-[12.5px] font-medium">{e.summary}</p>
      {!e.state ? (
        <div className="mt-2 flex gap-2">
          <button onClick={() => onDecide(e.id, true)} className="rounded-md bg-accent px-3 py-1 text-[12px] font-medium text-accent-fg">Confirm</button>
          <button onClick={() => onDecide(e.id, false)} className="rounded-md border px-3 py-1 text-[12px]">Cancel</button>
        </div>
      ) : (
        <p className={cn("mt-1.5 flex items-center gap-1 text-[12px]", e.state === "error" ? "text-danger" : "text-fg-muted")}>
          {e.state === "done" && <Check className="h-3.5 w-3.5 text-accent" />}
          {e.state === "done" ? `Done ${e.result ?? ""}` : e.state === "cancelled" ? "Cancelled, nothing changed." : e.result}
        </p>
      )}
    </div>
  );
}

/** Small Markdown subset: paragraphs, **bold**, `code`, ``` blocks, lists and tables. Never renders HTML. */
function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; ) {
    const l = lines[i];
    if (l.startsWith("```")) {
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++) body.push(lines[i]);
      i++;
      blocks.push(<pre key={i} className="scrollbar-thin overflow-x-auto rounded-md bg-bg-subtle p-2.5 font-mono text-[11.5px]">{body.join("\n")}</pre>);
    } else if (l.trim().startsWith("|")) {
      const rows: string[][] = [];
      for (; i < lines.length && lines[i].trim().startsWith("|"); i++) {
        if (/^\s*\|[\s:|-]+\|\s*$/.test(lines[i])) continue;
        rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
      }
      blocks.push(
        <div key={i} className="scrollbar-thin overflow-x-auto rounded-md border">
          <table className="w-full text-[12px]">
            <tbody>{rows.map((r, ri) => <tr key={ri} className={cn("border-b last:border-b-0", ri === 0 && "bg-bg-subtle font-medium")}>{r.map((c, ci) => <td key={ci} className="px-2.5 py-1.5">{inline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
    } else if (/^\s*([-*]|\d+\.)\s/.test(l)) {
      const items: string[] = [];
      for (; i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i]); i++) items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s/, ""));
      blocks.push(<ul key={i} className="list-disc space-y-0.5 pl-5">{items.map((t, k) => <li key={k}>{inline(t)}</li>)}</ul>);
    } else if (!l.trim()) {
      i++;
    } else {
      const para: string[] = [];
      for (; i < lines.length && lines[i].trim() && !lines[i].trim().startsWith("|") && !lines[i].startsWith("```") && !/^\s*([-*]|\d+\.)\s/.test(lines[i]); i++) para.push(lines[i].replace(/^#+\s*/, ""));
      blocks.push(<p key={i} className="leading-[1.55]">{para.map((t, k) => <Fragment key={k}>{k > 0 && <br />}{inline(t)}</Fragment>)}</p>);
    }
  }
  return <div className="space-y-2">{blocks}</div>;
}

function inline(t: string): ReactNode[] {
  return t.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <b key={i} className="font-semibold">{part.slice(2, -2)}</b>
    : part.startsWith("`") && part.endsWith("`") ? <code key={i} className="rounded bg-bg-muted px-1 font-mono text-[12px]">{part.slice(1, -1)}</code>
    : part,
  );
}
