"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, Pencil, Plug, Plus, Server, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useMe } from "@/features/shell/use-me";
import { PageHeader } from "@/features/shell/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, ConfirmDialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Badge, ErrorBox, Spinner } from "@/components/ui/misc";
import { Picker } from "@/components/ui/picker";

export interface Provider { id: string; name: string; kind: "anthropic" | "openai"; baseUrl: string; model: string; hasKey: boolean; local: boolean }
export type AiPolicy = "off" | "local" | "any";

/** Ready-made settings; every OpenAI-compatible server works with "Custom". */
const PRESETS: { id: string; label: string; kind: Provider["kind"]; baseUrl: string; model: string; local: boolean; needsKey: boolean }[] = [
  { id: "anthropic", label: "Claude (Anthropic)", kind: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude-sonnet-5-5", local: false, needsKey: true },
  { id: "openai", label: "OpenAI", kind: "openai", baseUrl: "https://api.openai.com/v1", model: "", local: false, needsKey: true },
  { id: "grok", label: "Grok (xAI)", kind: "openai", baseUrl: "https://api.x.ai/v1", model: "", local: false, needsKey: true },
  { id: "gemini", label: "Gemini", kind: "openai", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "", local: false, needsKey: true },
  { id: "openrouter", label: "OpenRouter", kind: "openai", baseUrl: "https://openrouter.ai/api/v1", model: "", local: false, needsKey: true },
  { id: "ollama", label: "Ollama (local)", kind: "openai", baseUrl: "http://localhost:11434/v1", model: "llama3.1", local: true, needsKey: false },
  { id: "custom", label: "Self-hosted / custom (OpenAI-compatible)", kind: "openai", baseUrl: "http://", model: "", local: true, needsKey: false },
];

const POLICY: Record<AiPolicy, { label: string; hint: string }> = {
  off: { label: "Off", hint: "No AI can read this connection" },
  local: { label: "Local models only", hint: "Only models marked local (Ollama, self-hosted). Hidden from MCP clients." },
  any: { label: "Any AI", hint: "Any model, and MCP clients (Claude, ChatGPT, Cursor, VS Code)" },
};

export function AiSettings() {
  const me = useMe();
  const isAdmin = !!me.data?.user.isAdmin;
  return (
    <>
      <PageHeader crumbs={[{ label: "AI" }]} />
      <div className="scrollbar-thin flex-1 overflow-auto">
        <div className="mx-auto max-w-[880px] space-y-8 p-6">
          {isAdmin && <Models />}
          {isAdmin && <Rules />}
          <McpAccess />
          <Contract />
        </div>
      </div>
    </>
  );
}

function Section({ title, hint, action, children }: { title: string; hint: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <p className="mt-0.5 text-[12.5px] text-fg-muted">{hint}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// ---------------- Models ----------------

function Models() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ai-providers"], queryFn: () => api<{ providers: Provider[] }>("/api/ai/providers") });
  const [edit, setEdit] = useState<Provider | "new" | null>(null);
  const [del, setDel] = useState<Provider | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["ai-providers"] });

  async function test(p: Provider) {
    setTesting(p.id);
    try {
      const r = await api<{ ok: boolean; toolsOk?: boolean; ms?: number; error?: string }>(`/api/ai/providers/${p.id}/test`, { body: {} });
      if (!r.ok) toast.error(r.error ?? "Test failed");
      else if (!r.toolsOk) toast.warning("The model answered but did not call a tool. Pick a model that supports tool calling.");
      else toast.success(`Works · tool calling OK · ${Number(r.ms)} ms`);
    } catch (e) { toast.error((e as Error).message); } finally { setTesting(null); }
  }

  return (
    <Section title="Models for the chat" hint="Cloud AI with your own key, Ollama on your machine, or a model on your own server." action={<Button variant="primary" onClick={() => setEdit("new")}><Plus className="h-3.5 w-3.5" />Add model</Button>}>
      <div className="overflow-hidden rounded-lg border bg-panel">
        {q.isLoading && <Spinner className="m-4" />}
        <ErrorBox error={q.error} />
        {q.data?.providers.map((p) => (
          <div key={p.id} className="group flex items-center gap-3 border-b px-4 py-3 last:border-b-0">
            <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", p.local ? "bg-accent-soft text-accent" : "bg-bg-muted text-fg-muted")}>{p.local ? <Server className="h-4 w-4" /> : <Zap className="h-4 w-4" />}</span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[13.5px] font-medium">{p.name}<Badge tone={p.local ? "accent" : "neutral"}>{p.local ? "Local" : "Cloud"}</Badge></p>
              <p className="truncate font-mono text-[11px] text-fg-subtle">{p.model} · {p.baseUrl}</p>
            </div>
            <Button loading={testing === p.id} onClick={() => test(p)}>Test</Button>
            <Button size="icon" variant="ghost" title="Edit" onClick={() => setEdit(p)}><Pencil className="h-3.5 w-3.5" /></Button>
            <Button size="icon" variant="ghost" title="Remove" onClick={() => setDel(p)}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
        ))}
        {q.data?.providers.length === 0 && <p className="px-4 py-8 text-center text-[12.5px] text-fg-muted">No models yet. Add one to use the chat.</p>}
      </div>
      {edit && <ModelDialog p={edit === "new" ? null : edit} onClose={() => setEdit(null)} onDone={refresh} />}
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title={`Remove ${del?.name}?`} message="Its saved key is deleted too." confirmLabel="Remove"
        onConfirm={async () => { await api(`/api/ai/providers/${del!.id}`, { method: "DELETE" }); setDel(null); refresh(); }} />
    </Section>
  );
}

function ModelDialog({ p, onClose, onDone }: { p: Provider | null; onClose: () => void; onDone: () => void }) {
  const [preset, setPreset] = useState(p ? "" : "anthropic");
  const start = PRESETS.find((x) => x.id === "anthropic")!;
  const [name, setName] = useState(p?.name ?? start.label);
  const [kind, setKind] = useState<Provider["kind"]>(p?.kind ?? start.kind);
  const [baseUrl, setBaseUrl] = useState(p?.baseUrl ?? start.baseUrl);
  const [model, setModel] = useState(p?.model ?? start.model);
  const [key, setKey] = useState("");
  const [local, setLocal] = useState(p?.local ?? start.local);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  function pick(id: string) {
    const x = PRESETS.find((y) => y.id === id)!;
    setPreset(id); setName(x.label); setKind(x.kind); setBaseUrl(x.baseUrl); setModel(x.model); setLocal(x.local);
  }
  async function save() {
    setBusy(true); setErr(null);
    try {
      const body = { name, kind, baseUrl, model, local, ...(key ? { key } : {}) };
      if (p) await api(`/api/ai/providers/${p.id}`, { method: "PATCH", body });
      else await api("/api/ai/providers", { body });
      toast.success("Model saved");
      onDone(); onClose();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={p ? `Edit ${p.name}` : "Add model"} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!name || !baseUrl || !model} onClick={save}>Save</Button></>}>
      <div className="space-y-3">
        {!p && (
          <Field label="Type">
            <Picker value={preset} onChange={pick} options={PRESETS.map((x) => ({ value: x.id, label: x.label, hint: x.local ? "local" : undefined }))} />
          </Field>
        )}
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" data-1p-ignore /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="API format">
            <Picker value={kind} onChange={setKind} options={[{ value: "openai", label: "OpenAI-compatible" }, { value: "anthropic", label: "Anthropic" }]} />
          </Field>
          <Field label="Model"><Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="e.g. llama3.1, gpt-4.1-mini" className="font-mono text-xs" autoComplete="off" data-1p-ignore /></Field>
        </div>
        <Field label="Base URL" hint={kind === "openai" ? "We call {Base URL}/chat/completions" : "We call {Base URL}/v1/messages"}>
          <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} className="font-mono text-xs" autoComplete="off" data-1p-ignore />
        </Field>
        <Field label="API key" hint={p?.hasKey ? "Leave empty to keep the saved key." : "Optional for Ollama and most self-hosted servers. Stored encrypted."}>
          <Input type="text" value={key} onChange={(e) => setKey(e.target.value)} style={{ WebkitTextSecurity: "disc" } as React.CSSProperties} autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" className="font-mono text-xs" />
        </Field>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-md border p-3">
          <input type="checkbox" checked={local} onChange={(e) => setLocal(e.target.checked)} className="mt-0.5 accent-[var(--accent)]" />
          <span className="text-[12.5px]"><b className="font-medium">Runs on infrastructure we control</b><br /><span className="text-fg-muted">Tick only for Ollama or your own server. Connections set to “Local models only” (like production) accept only these.</span></span>
        </label>
        <ErrorBox error={err} />
      </div>
    </Dialog>
  );
}

// ---------------- Connection rules ----------------

function Rules() {
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ai-policy"], queryFn: () => api<{ policies: Record<string, AiPolicy> }>("/api/ai/policy") });
  async function set(connectionId: string, policy: AiPolicy) {
    await api("/api/ai/policy", { method: "PUT", body: { connectionId, policy } });
    void qc.invalidateQueries({ queryKey: ["ai-policy"] });
    toast.success("Saved");
  }
  return (
    <Section title="Which AI may read each connection" hint="Production starts on “Local models only”, so its data never goes to an outside company.">
      <div className="overflow-hidden rounded-lg border bg-panel">
        {me.data?.connections.map((c) => {
          const cur = q.data?.policies[c.id] ?? "off";
          return (
            <div key={c.id} className="flex flex-wrap items-center gap-3 border-b px-4 py-3 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium">{c.name} <span className="ml-1 text-[11px] font-normal capitalize text-fg-subtle">{c.environment}</span></p>
                <p className="text-[11.5px] text-fg-muted">{POLICY[cur].hint}</p>
              </div>
              <div className="flex rounded-md bg-bg-muted p-0.5">
                {(Object.keys(POLICY) as AiPolicy[]).map((k) => (
                  <button key={k} onClick={() => set(c.id, k)} className={cn("rounded px-2.5 py-1 text-[12px] transition-colors", cur === k ? "bg-panel font-medium text-fg shadow-sm" : "text-fg-muted hover:text-fg")}>{POLICY[k].label}</button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

// ---------------- MCP access ----------------

function McpAccess() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ai-tokens"], queryFn: () => api<{ tokens: { id: string; name: string; created_at: number; last_used_at: number | null }[] }>("/api/ai/tokens") });
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [client, setClient] = useState("claude-code");
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/api/mcp`;
  const tok = fresh ?? "<your token>";

  async function create() {
    const r = await api<{ token: string }>("/api/ai/tokens", { body: { name: name || "My token" } });
    setFresh(r.token); setName("");
    void qc.invalidateQueries({ queryKey: ["ai-tokens"] });
  }
  const snippets: Record<string, { label: string; text: string }> = {
    "claude-code": { label: "Claude Code", text: `claude mcp add --transport http mongo-admin ${url} \\\n  --header "Authorization: Bearer ${tok}"` },
    cursor: { label: "Cursor", text: JSON.stringify({ mcpServers: { "mongo-admin": { url, headers: { Authorization: `Bearer ${tok}` } } } }, null, 2) },
    vscode: { label: "VS Code", text: JSON.stringify({ servers: { "mongo-admin": { type: "http", url, headers: { Authorization: `Bearer ${tok}` } } } }, null, 2) },
    desktop: { label: "Claude Desktop", text: JSON.stringify({ mcpServers: { "mongo-admin": { command: "npx", args: ["-y", "mcp-remote", url, "--header", `Authorization: Bearer ${tok}`] } } }, null, 2) },
  };
  const where: Record<string, string> = { "claude-code": "Run in a terminal", cursor: "~/.cursor/mcp.json", vscode: ".vscode/mcp.json", desktop: "claude_desktop_config.json" };

  return (
    <Section title="Connect Claude, Cursor, VS Code (MCP)" hint="Your token gives an AI tool the same read access you have. Writes are never allowed over MCP.">
      <div className="space-y-3 rounded-lg border bg-panel p-4">
        <div className="flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Token name, e.g. My laptop · Cursor" autoComplete="off" data-1p-ignore />
          <Button variant="primary" onClick={create}><KeyRound className="h-3.5 w-3.5" />Create token</Button>
        </div>
        {fresh && (
          <div className="rounded-md border border-accent/40 bg-accent-soft p-3">
            <p className="mb-1.5 text-[12px] font-medium text-accent">Copy it now: it is shown only once.</p>
            <CopyLine text={fresh} />
          </div>
        )}
        {q.data?.tokens.map((t) => (
          <div key={t.id} className="flex items-center gap-3 text-[12.5px]">
            <Plug className="h-3.5 w-3.5 text-fg-subtle" />
            <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
            <span className="text-[11px] text-fg-subtle">{t.last_used_at ? `used ${new Date(Number(t.last_used_at)).toLocaleString()}` : "never used"}</span>
            <button onClick={async () => { await api(`/api/ai/tokens/${t.id}`, { method: "DELETE" }); void qc.invalidateQueries({ queryKey: ["ai-tokens"] }); }} className="rounded px-2 py-1 text-[11.5px] text-danger hover:bg-danger-soft">Revoke</button>
          </div>
        ))}
        <div className="border-t pt-3">
          <div className="mb-2 flex flex-wrap items-center gap-1 rounded-md bg-bg-muted p-0.5 text-[12px]">
            {Object.entries(snippets).map(([k, s]) => (
              <button key={k} onClick={() => setClient(k)} className={cn("rounded px-2.5 py-1", client === k ? "bg-panel font-medium shadow-sm" : "text-fg-muted hover:text-fg")}>{s.label}</button>
            ))}
          </div>
          <p className="mb-1 text-[11px] text-fg-subtle">{where[client]}</p>
          <CopyBlock text={snippets[client].text} />
          <p className="mt-2 text-[11.5px] text-fg-muted">Claude.ai and ChatGPT connectors run in the cloud: they need this server on a public HTTPS address, and sign-in with OAuth (coming next).</p>
        </div>
      </div>
    </Section>
  );
}

function CopyLine({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded bg-panel px-2.5 py-1.5 font-mono text-[12px]">
      <span className="min-w-0 flex-1 truncate">{text}</span>
      <button onClick={() => { void navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1200); }} className="text-fg-muted hover:text-fg" title="Copy">{ok ? <Check className="h-3.5 w-3.5 text-accent" /> : <Copy className="h-3.5 w-3.5" />}</button>
    </div>
  );
}

function CopyBlock({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="relative">
      <pre className="scrollbar-thin overflow-x-auto rounded-md bg-bg-subtle p-3 pr-10 font-mono text-[11.5px] leading-5">{text}</pre>
      <button onClick={() => { void navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1200); }} className="absolute right-2 top-2 rounded p-1 text-fg-muted hover:bg-bg-muted hover:text-fg" title="Copy">{ok ? <Check className="h-3.5 w-3.5 text-accent" /> : <Copy className="h-3.5 w-3.5" />}</button>
    </div>
  );
}

// ---------------- Contract ----------------

function Contract() {
  return (
    <Section title="Bring your own model: the contract" hint="Any server that speaks this format works: Ollama, vLLM, LM Studio, llama.cpp, LiteLLM, TGI.">
      <div className="space-y-2 rounded-lg border bg-panel p-4 text-[12.5px] leading-5">
        <p><b>Request</b>: <code className="font-mono">POST {"{Base URL}"}/chat/completions</code> with <code className="font-mono">Authorization: Bearer {"{key}"}</code> (if set).</p>
        <CopyBlock text={`{
  "model": "your-model",
  "messages": [{ "role": "system", "content": "…" }, { "role": "user", "content": "How many orders today?" }],
  "tools": [{ "type": "function", "function": { "name": "count", "description": "…", "parameters": { "type": "object", … } } }],
  "tool_choice": "auto"
}`} />
        <p><b>Response</b>: either an answer, or tool calls we run and send back as <code className="font-mono">{`{ "role": "tool", "tool_call_id": "…", "content": "…" }`}</code>.</p>
        <CopyBlock text={`{ "choices": [{ "message": {
  "role": "assistant", "content": null,
  "tool_calls": [{ "id": "call_1", "type": "function",
    "function": { "name": "count", "arguments": "{\\"connection_id\\":\\"…\\",\\"database\\":\\"shop\\",\\"collection\\":\\"orders\\"}" } }]
} }] }`} />
        <p><b>Needs</b>: a model with tool calling (e.g. Llama 3.1+, Qwen 2.5+, Mistral). Ollama: <code className="font-mono">ollama pull llama3.1</code>, Base URL <code className="font-mono">http://localhost:11434/v1</code>. Use the <b>Test</b> button to check.</p>
      </div>
    </Section>
  );
}
