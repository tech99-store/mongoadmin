"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Layers, Search, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/features/shell/page-header";
import { useMe } from "@/features/shell/use-me";

interface Item { kind: "query" | "pipeline"; cid: string; db: string; coll: string; name: string; text: string; at?: number }

/** Saved favourite queries and pipelines from every collection (browser-local, like Compass "My Queries"). */
export default function MyQueries() {
  const me = useMe();
  const [items, setItems] = useState<Item[]>([]);
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState<"all" | Item["kind"]>("all");

  useEffect(() => {
    const out: Item[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) ?? "";
        const [prefix, cid, db, ...rest] = k.split(":");
        const coll = rest.join(":");
        if (prefix === "ma-hist") {
          for (const h of JSON.parse(localStorage.getItem(k) ?? "[]")) if (h.fav) out.push({ kind: "query", cid, db, coll, name: h.fav, text: [h.filter && `filter ${h.filter}`, h.sort && `sort ${h.sort}`, h.project && `project ${h.project}`].filter(Boolean).join("  ·  ") || "{}", at: h.at });
        } else if (prefix === "ma-pipe") {
          for (const p of JSON.parse(localStorage.getItem(k) ?? "[]")) out.push({ kind: "pipeline", cid, db, coll, name: p.name, text: p.text.replace(/\s+/g, " ") });
        }
      }
    } catch {}
    setItems(out.sort((a, b) => (b.at ?? 0) - (a.at ?? 0)));
  }, []);

  const conn = (id: string) => me.data?.connections.find((c) => c.id === id)?.name ?? "Unknown connection";
  const f = filter.toLowerCase();
  const shown = items.filter((i) => (kind === "all" || i.kind === kind)).filter((i) => !f || [i.name, i.db, i.coll, i.text].some((x) => x.toLowerCase().includes(f)));

  const count = (k: Item["kind"]) => items.filter((i) => i.kind === k).length;

  return (
    <>
      <PageHeader
        crumbs={[{ label: "My Queries" }]}
        actions={
          <>
            <div className="flex gap-0.5 rounded-md bg-bg-muted p-0.5">
              {([["all", "All", items.length], ["query", "Queries", count("query")], ["pipeline", "Pipelines", count("pipeline")]] as const).map(([k, label, n]) => (
                <button key={k} onClick={() => setKind(k)} className={cn("flex h-6 items-center gap-1 rounded px-2 text-[11.5px] transition-colors", kind === k ? "bg-panel font-medium text-fg shadow-sm" : "text-fg-muted hover:text-fg")}>
                  {label}<span className="text-[10px] text-fg-subtle">{n}</span>
                </button>
              ))}
            </div>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle" />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search saved queries" className="h-7 w-full rounded-md border bg-panel pl-7 pr-2 text-xs outline-none focus:border-accent" />
            </div>
          </>
        }
      />
      <div className="scrollbar-thin flex-1 overflow-auto p-4">
        {shown.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center pb-16 text-center">
            <p className="text-[14px] font-semibold">{items.length ? "Nothing matches" : "No saved queries yet"}</p>
            {items.length ? (
              <p className="mt-1 text-[12.5px] text-fg-muted">Try another search or filter.</p>
            ) : (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11.5px] text-fg-muted">
                <span className="flex items-center gap-1.5 rounded-full border bg-panel px-2.5 py-1"><Star className="h-3 w-3 text-amber-500" />Star a query in History</span>
                <span className="text-fg-subtle">or</span>
                <span className="flex items-center gap-1.5 rounded-full border bg-panel px-2.5 py-1"><Layers className="h-3 w-3 text-accent" />Save a pipeline</span>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border bg-panel">
            {shown.map((i, n) => (
              <Link
                key={n}
                href={`/c/${i.cid}/${encodeURIComponent(i.db)}/${encodeURIComponent(i.coll)}${i.kind === "pipeline" ? "?tab=aggregations" : ""}`}
                className="group flex items-center gap-3 border-b px-3 py-2 transition-colors last:border-b-0 hover:bg-bg-subtle"
              >
                {i.kind === "query" ? <Star className="h-3.5 w-3.5 shrink-0 text-amber-500" /> : <Layers className="h-3.5 w-3.5 shrink-0 text-accent" />}
                <span className="w-48 shrink-0 truncate text-[12.5px] font-medium">{i.name}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-fg-muted">{i.text}</span>
                <span className="shrink-0 truncate text-[11px] text-fg-subtle">{conn(i.cid)} · {i.db}.{i.coll}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-fg-subtle group-hover:text-accent" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
