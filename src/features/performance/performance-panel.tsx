"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play, X } from "lucide-react";
import { toast } from "sonner";
import type { Document } from "bson";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ErrorBox } from "@/components/ui/misc";
import { formatBytes, formatNumber, num } from "@/lib/utils";
import { can, type Role } from "@/features/shell/use-me";
import { toShell } from "@/features/documents/bson-format";

interface Snap { at: number; opcounters: Record<string, unknown>; connections: { current: unknown; available: unknown }; network: { bytesIn: unknown; bytesOut: unknown } | null; mem?: { resident: unknown; virtual: unknown }; host: string; version: string; uptime: unknown; ops: { opid: unknown; op: string; ns: string; secs: unknown; desc: string; client?: string; command?: Document }[] }
interface Point { t: number; insert: number; query: number; update: number; delete: number; getmore: number; command: number; conns: number; netIn: number; netOut: number; mem: number }

const MAX_POINTS = 120;
const OP_COLORS: Record<string, string> = { insert: "#14b8a6", query: "#3b82f6", update: "#f59e0b", delete: "#ef4444", getmore: "#8b5cf6", command: "#64748b" };

/** Live server stats polled once per second; rates computed from counter deltas (Compass Performance tab). */
export function PerformancePanel({ cid, role }: { cid: string; role: Role | null }) {
  const [paused, setPaused] = useState(false);
  const [points, setPoints] = useState<Point[]>([]);
  const [latest, setLatest] = useState<Snap | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const prev = useRef<Snap | null>(null);

  useEffect(() => {
    if (paused) return;
    let alive = true;
    const tick = async () => {
      try {
        const s = await api<Snap>(`/api/c/${cid}/server`, { query: { ops: 1 } });
        if (!alive) return;
        const p = prev.current;
        if (p) {
          const dt = Math.max((num(s.at) - num(p.at)) / 1000, 0.001);
          const rate = (k: string) => Math.max(0, (num(s.opcounters[k]) - num(p.opcounters[k])) / dt);
          setPoints((pts) => [
            ...pts.slice(-MAX_POINTS + 1),
            {
              t: num(s.at), insert: rate("insert"), query: rate("query"), update: rate("update"), delete: rate("delete"), getmore: rate("getmore"), command: rate("command"),
              conns: num(s.connections.current),
              netIn: s.network && p.network ? Math.max(0, (num(s.network.bytesIn) - num(p.network.bytesIn)) / dt) : 0,
              netOut: s.network && p.network ? Math.max(0, (num(s.network.bytesOut) - num(p.network.bytesOut)) / dt) : 0,
              mem: num(s.mem?.resident ?? 0),
            },
          ]);
        }
        prev.current = s;
        setLatest(s);
        setErr(null);
      } catch (e) {
        setErr(e);
      }
    };
    void tick();
    const id = setInterval(tick, 1000);
    return () => { alive = false; clearInterval(id); };
  }, [cid, paused]);

  async function kill(opid: unknown) {
    try {
      await api(`/api/c/${cid}/server`, { method: "DELETE", body: { opid: num(opid) } });
      toast.success(`Killed operation ${String(opid)}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const last = points.at(-1);
  return (
    <div className="scrollbar-thin flex-1 overflow-auto p-4">
      <div className="mb-3 flex items-center gap-3 text-xs text-fg-muted">
        {latest && <span>{latest.host} · MongoDB {latest.version} · up {Math.round(num(latest.uptime) / 3600)} h</span>}
        <Button className="ml-auto" onClick={() => setPaused((p) => !p)}>{paused ? <><Play className="h-3.5 w-3.5" />Resume</> : <><Pause className="h-3.5 w-3.5" />Pause</>}</Button>
      </div>
      <ErrorBox error={err} />
      <div className="grid gap-3 lg:grid-cols-2">
        <Chart title="Operations / sec" points={points} series={Object.keys(OP_COLORS).map((k) => ({ key: k as keyof Point, color: OP_COLORS[k], label: k }))} format={(v) => v.toFixed(1)} />
        <Chart title="Connections" points={points} series={[{ key: "conns", color: "#14b8a6", label: "current" }]} format={(v) => formatNumber(Math.round(v))} />
        <Chart title="Network / sec" points={points} series={[{ key: "netIn", color: "#3b82f6", label: "in" }, { key: "netOut", color: "#f59e0b", label: "out" }]} format={(v) => formatBytes(v)} />
        <Chart title="Memory (resident)" points={points} series={[{ key: "mem", color: "#8b5cf6", label: "resident" }]} format={(v) => `${formatNumber(v)} MB`} />
      </div>

      <div className="mt-4 rounded-lg border bg-panel">
        <div className="flex h-9 items-center border-b px-3 text-xs font-semibold">Active operations {latest && <span className="ml-2 font-normal text-fg-muted">({latest.ops.length})</span>}{last && <span className="ml-auto font-normal text-fg-subtle">updated {new Date(last.t).toLocaleTimeString()}</span>}</div>
        <table className="w-full text-xs">
          <thead className="bg-bg-muted text-left text-[11px] text-fg-muted"><tr>{["opid", "op", "namespace", "running", "client", "command", ""].map((h) => <th key={h} className="px-3 py-1.5 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {latest?.ops.length === 0 && <tr><td colSpan={7} className="px-3 py-4 text-center text-fg-muted">No active operations</td></tr>}
            {latest?.ops.map((o) => (
              <tr key={String(o.opid)} className="border-t">
                <td className="px-3 py-1.5 font-mono">{String(o.opid)}</td>
                <td className="px-3 py-1.5">{o.op}</td>
                <td className="px-3 py-1.5 font-mono">{o.ns}</td>
                <td className="px-3 py-1.5">{num(o.secs)} s</td>
                <td className="px-3 py-1.5 font-mono text-[11px]">{o.client ?? o.desc}</td>
                <td className="max-w-md truncate px-3 py-1.5 font-mono text-[11px]" title={o.command ? toShell(o.command) : ""}>{o.command ? toShell(o.command).replace(/\s+/g, " ") : ""}</td>
                <td className="px-3 py-1.5 text-right">{can(role, "admin") && <Button size="xs" variant="danger-outline" onClick={() => kill(o.opid)}><X className="h-3 w-3" />Kill</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Tiny dependency-free SVG line chart. */
function Chart({ title, points, series, format }: { title: string; points: Point[]; series: { key: keyof Point; color: string; label: string }[]; format: (v: number) => string }) {
  const W = 600, H = 140;
  const max = Math.max(1, ...points.flatMap((p) => series.map((s) => Number(p[s.key]))));
  const x = (i: number) => (i / (MAX_POINTS - 1)) * W;
  const y = (v: number) => H - (v / max) * (H - 10) - 2;
  const offset = MAX_POINTS - points.length;
  const last = points.at(-1);
  return (
    <div className="rounded-lg border bg-panel p-3">
      <div className="mb-1 flex items-center gap-3 text-xs">
        <span className="font-semibold">{title}</span>
        <span className="ml-auto flex flex-wrap gap-2">
          {series.map((s) => (
            <span key={s.label} className="flex items-center gap-1 text-[11px] text-fg-muted">
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.label} {last ? format(Number(last[s.key])) : "—"}
            </span>
          ))}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-32 w-full" preserveAspectRatio="none">
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="var(--border)" strokeWidth="1" />)}
        {series.map((s) => (
          <polyline key={s.label} fill="none" stroke={s.color} strokeWidth="1.75" vectorEffect="non-scaling-stroke" points={points.map((p, i) => `${x(i + offset)},${y(Number(p[s.key]))}`).join(" ")} />
        ))}
      </svg>
      <p className="text-right text-[10px] text-fg-subtle">peak {format(max)} · last 2 min</p>
    </div>
  );
}
