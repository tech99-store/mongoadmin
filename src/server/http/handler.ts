import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { EJSON } from "bson";
import { ZodError } from "zod";
import { MongoServerError } from "mongodb";
import { HttpError } from "./errors";

type Ctx<P> = { params: Promise<P> };

/**
 * Wrap a route handler: same-origin check for mutations, consistent JSON errors.
 * Responses are EJSON (canonical) so BSON types (ObjectId, Date, Decimal128...) survive the trip.
 */
export function route<P = Record<string, string>>(fn: (req: NextRequest, params: P) => Promise<unknown>) {
  return async (req: NextRequest, ctx: Ctx<P>) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") assertSameOrigin(req);
      const out = await fn(req, await ctx.params);
      if (out instanceof Response) return out;
      return new NextResponse(EJSON.stringify(out ?? { ok: true }, { relaxed: false }), {
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (new URL(origin).host !== host) throw new HttpError(403, "Cross-origin request blocked", "csrf");
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
  if (e instanceof ZodError) {
    return NextResponse.json({ error: e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "), code: "validation" }, { status: 400 });
  }
  if (e instanceof MongoServerError) {
    return NextResponse.json({ error: e.message, code: `mongo_${e.codeName ?? e.code}` }, { status: 400 });
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/ECONNREFUSED|Server selection timed out|getaddrinfo|ENOTFOUND|Authentication failed/i.test(msg)) {
    return NextResponse.json({ error: msg, code: "connection" }, { status: 502 });
  }
  console.error("[api]", e);
  return NextResponse.json({ error: "Internal error", code: "internal" }, { status: 500 });
}

/** Parse request JSON body as EJSON (keeps ObjectId/Date/etc.). */
export async function ejsonBody<T = unknown>(req: NextRequest): Promise<T> {
  const text = await req.text();
  if (!text) return {} as T;
  return EJSON.parse(text, { relaxed: false }) as T;
}
