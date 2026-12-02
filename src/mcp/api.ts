import "server-only";
import { z } from "zod";
import { errorResponse, route } from "@/server/http/handler";
import { HttpError } from "@/server/http/errors";
import { requireAdmin, requireUser } from "@/server/auth/access";
import { audit } from "@/server/audit/audit";
import { AI_POLICIES, allPolicies, providers, setPolicy, tokens } from "./store";
import { runAgent, testProvider, type AgentEvent } from "./agent";
import { decide } from "./pending";

// ---------- chat ----------

const chatBody = z.object({
  providerId: z.string().min(1),
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000) })).min(1).max(60),
  context: z.object({ connectionId: z.string().optional(), db: z.string().optional(), coll: z.string().optional() }).default({}),
});

/** POST /api/ai/chat → NDJSON stream of AgentEvent (one JSON object per line). */
export async function chatPOST(req: Request) {
  try {
    // Same-origin check (this route streams, so it does not use the shared route() wrapper).
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (origin && new URL(origin).host !== host) throw new HttpError(403, "Cross-origin request blocked", "csrf");
    const user = await requireUser();
    const b = chatBody.parse(await req.json());
    const enc = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(ctl) {
        const emit = (e: AgentEvent) => ctl.enqueue(enc.encode(JSON.stringify(e) + "\n"));
        await runAgent(user, b.providerId, b.messages, b.context, emit);
        emit({ type: "done" });
        ctl.close();
      },
    });
    return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store", "x-accel-buffering": "no" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export const confirmPOST = route(async (req) => {
  const user = await requireUser();
  const b = z.object({ id: z.string().min(1), run: z.boolean() }).parse(await req.json());
  return decide(user, b.id, b.run);
});

// ---------- providers (models) ----------

const providerBody = z.object({
  name: z.string().min(1).max(60),
  kind: z.enum(["anthropic", "openai"]),
  baseUrl: z.string().min(1),
  model: z.string().min(1).max(200),
  key: z.string().max(4000).optional(),
  local: z.boolean(),
});

/** Every signed-in user sees the models (never the keys) to pick one in the chat. */
export const providersGET = route(async () => {
  await requireUser();
  return { providers: providers.list() };
});
export const providersPOST = route(async (req) => {
  const u = await requireAdmin();
  const p = providers.create(providerBody.parse(await req.json()));
  await audit({ userId: u.id, userEmail: u.email, action: "ai.provider.create", detail: { name: p.name, baseUrl: p.baseUrl, local: p.local } });
  return { provider: { ...p, key: undefined } };
});
export const providerPATCH = route<{ id: string }>(async (req, { id }) => {
  const u = await requireAdmin();
  const p = providers.update(id, providerBody.partial().parse(await req.json()));
  await audit({ userId: u.id, userEmail: u.email, action: "ai.provider.update", detail: { name: p.name, baseUrl: p.baseUrl, local: p.local } });
  return { provider: { ...p, key: undefined } };
});
export const providerDELETE = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireAdmin();
  providers.remove(id);
  await audit({ userId: u.id, userEmail: u.email, action: "ai.provider.delete", detail: { id } });
  return { ok: true };
});
export const providerTestPOST = route<{ id: string }>(async (_req, { id }) => {
  await requireAdmin();
  try {
    return await testProvider(id);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
});

// ---------- connection policy ----------

export const policyGET = route(async () => {
  await requireUser();
  return { policies: allPolicies() };
});
export const policyPUT = route(async (req) => {
  const u = await requireAdmin();
  const b = z.object({ connectionId: z.string().min(1), policy: z.enum(AI_POLICIES as [string, ...string[]]) }).parse(await req.json());
  setPolicy(b.connectionId, b.policy as (typeof AI_POLICIES)[number]);
  await audit({ userId: u.id, userEmail: u.email, action: "ai.policy", connectionId: b.connectionId, detail: { policy: b.policy } });
  return { ok: true };
});

// ---------- personal tokens (MCP) ----------

export const tokensGET = route(async () => {
  const u = await requireUser();
  return { tokens: tokens.list(u.id) };
});
export const tokensPOST = route(async (req) => {
  const u = await requireUser();
  const { name } = z.object({ name: z.string().min(1).max(60) }).parse(await req.json());
  const t = tokens.create(u.id, name);
  await audit({ userId: u.id, userEmail: u.email, action: "ai.token.create", detail: { name } });
  return t;
});
export const tokenDELETE = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  tokens.remove(u.id, id);
  await audit({ userId: u.id, userEmail: u.email, action: "ai.token.revoke", detail: { id } });
  return { ok: true };
});
