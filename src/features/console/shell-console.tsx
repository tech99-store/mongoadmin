"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useTree } from "@/features/shell/use-me";
import { toShell } from "@/features/documents/bson-format";
import { num } from "@/lib/utils";

interface Entry { input: string; db: string; output?: unknown; error?: string; ms?: number }

/** mongosh-like console. Commands are parsed and role-checked on the server; no arbitrary JS runs. */
export function ShellConsole({ cid }: { cid: string }) {
  const tree = useTree(cid);
  const [db, setDb] = useState<string>("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState("");
  const [hist, setHist] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!db && tree.data?.databases.length) setDb(tree.data.databases.find((d) => !["admin", "config", "local"].includes(d.name))?.name ?? tree.data.databases[0].name);
  }, [tree.data, db]);
  useEffect(() => { void bottom.current?.scrollIntoView({ block: "end" }); }, [entries]);

  async function run() {
    const line = input.trim();
    if (!line || busy) return;
    if (line === "cls" || line === "clear") { setEntries([]); setInput(""); return; }
    setBusy(true);
    setHist((h) => [line, ...h.filter((x) => x !== line)].slice(0, 100));
    setHi(-1);
    setInput("");
    try {
      const r = await api<{ db: string; output: unknown; ms: unknown }>(`/api/c/${cid}/shell`, { body: { db, input: line } });
      setEntries((e) => [...e, { input: line, db, output: r.output, ms: num(r.ms) }]);
      if (r.db !== db) setDb(r.db);
    } catch (e) {
      setEntries((x) => [...x, { input: line, db, error: (e as Error).message }]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function onKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void run(); }
    else if (e.key === "ArrowUp" && !input.includes("\n")) { e.preventDefault(); const n = Math.min(hi + 1, hist.length - 1); if (n >= 0) { setHi(n); setInput(hist[n]); } }
    else if (e.key === "ArrowDown" && !input.includes("\n")) { e.preventDefault(); const n = hi - 1; setHi(n); setInput(n >= 0 ? hist[n] : ""); }
    else if (e.key === "l" && e.ctrlKey) { e.preventDefault(); setEntries([]); }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#0b1220] font-mono text-[12.5px] text-slate-200" onClick={() => inputRef.current?.focus()}>
      <div className="scrollbar-thin flex-1 overflow-auto p-4">
        <p className="mb-3 text-slate-400">
          MongoAdmin shell · try <span className="text-teal-300">show collections</span>, <span className="text-teal-300">db.users.find({"{"} age: {"{"} $gt: 18 {"}"} {"}"}).sort({"{"} age: -1 {"}"}).limit(5)</span>, <span className="text-teal-300">use otherdb</span>. ↑/↓ history · Shift+Enter new line · Ctrl+L clear.
        </p>
        {entries.map((e, i) => (
          <div key={i} className="mb-3">
            <p><span className="text-teal-400">{e.db}&gt;</span> <span className="whitespace-pre-wrap">{e.input}</span></p>
            {e.error ? <p className="whitespace-pre-wrap text-red-400">{e.error}</p> : <pre className="whitespace-pre-wrap break-all text-slate-300">{typeof e.output === "string" ? e.output : toShell(e.output)}</pre>}
            {e.ms !== undefined && <p className="text-[10px] text-slate-500">{e.ms} ms</p>}
          </div>
        ))}
        <div ref={bottom} />
      </div>
      <div className="flex items-start gap-2 border-t border-slate-700 px-4 py-2">
        <span className="pt-0.5 text-teal-400">{db || "…"}&gt;</span>
        <textarea
          ref={inputRef}
          autoFocus
          rows={Math.min(8, input.split("\n").length)}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKey}
          spellCheck={false}
          className="flex-1 resize-none bg-transparent text-slate-100 outline-none"
          placeholder={busy ? "running…" : ""}
        />
      </div>
    </div>
  );
}
