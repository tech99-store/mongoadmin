import { EJSON } from "bson";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

/** fetch wrapper: same-origin, EJSON in/out so BSON types are preserved end to end. */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; ejson?: boolean; query?: Record<string, string | number | undefined> } = {}): Promise<T> {
  const url = new URL(path.startsWith("/") ? path : `/${path}`, window.location.origin);
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
    headers: init.body !== undefined ? { "content-type": "application/json" } : undefined,
    body: init.body === undefined ? undefined : init.ejson ? EJSON.stringify(init.body, { relaxed: false }) : JSON.stringify(init.body),
    credentials: "same-origin",
  });
  const text = await res.text();
  const data = text ? (res.headers.get("content-type")?.includes("json") ? EJSON.parse(text, { relaxed: false }) : text) : null;
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/api/auth")) window.location.href = "/login";
    const err = data as { error?: string; code?: string } | null;
    throw new ApiError(res.status, err?.error ?? `Request failed (${res.status})`, err?.code);
  }
  return data as T;
}

export const enc = encodeURIComponent;
export const collPath = (cid: string, db: string, coll: string) => `/api/c/${enc(cid)}/${enc(db)}/${enc(coll)}`;
