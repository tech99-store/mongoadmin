"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Braces, Layers, Star } from "lucide-react";
import { useMe } from "@/features/shell/use-me";
import { Empty } from "@/components/ui/misc";
import { Input } from "@/components/ui/input";

interface Item { kind: "query" | "pipeline"; cid: string; db: string; coll: string; name: string; text: string; at?: number }

/** Saved favourite queries and pipelines from every collection (browser-local, like Compass "My Queries"). */
export default function MyQueries() {
  const me = useMe();
  const [items, setItems] = useState<Item[]>([]);
  const [filter, setFilter] = useState("");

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
  const shown = items.filter((i) => !f || [i.name, i.db, i.coll, i.text].some((x) => x.toLowerCase().includes(f)));

  return (
    <div className="scrollbar-thin flex-1 overflow-auto p-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-4 flex items-center gap-3">
          <h1 className="text-xl font-semibold">My Queries</h1>
          <Input className="ml-auto w-64" placeholder="Search saved queries" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        {shown.length === 0 ? (
          <Empty title="No saved queries yet">Save a query with the history button in the Documents tab, or a pipeline in the Aggregations tab.</Empty>
        ) : (
          <div className="space-y-2">
            {shown.map((i, n) => (
              <Link
                key={n}
                href={`/c/${i.cid}/${encodeURIComponent(i.db)}/${encodeURIComponent(i.coll)}${i.kind === "pipeline" ? "?tab=aggregations" : ""}`}
                className="block rounded-lg border bg-panel px-4 py-3 hover:border-accent"
              >
                <div className="flex items-center gap-2">
                  {i.kind === "query" ? <Star className="h-4 w-4 text-amber-500" /> : <Layers className="h-4 w-4 text-accent" />}
                  <span className="font-semibold">{i.name}</span>
                  <span className="ml-auto flex items-center gap-1 text-[11px] text-fg-muted"><Braces className="h-3 w-3" />{conn(i.cid)} · {i.db}.{i.coll}</span>
                </div>
                <p className="mt-1.5 truncate font-mono text-[11.5px] text-fg-muted">{i.text}</p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
