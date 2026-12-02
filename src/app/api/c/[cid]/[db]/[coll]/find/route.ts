import { EJSON } from "bson";
import { route } from "@/server/http/handler";
import { badRequest } from "@/server/http/errors";
import { collScope } from "@/server/mongo/scope";
import { findPage } from "@/server/mongo/documents";

type P = { cid: string; db: string; coll: string };

export const GET = route<P>(async (req, p) => {
  const { coll } = await collScope(p.cid, p.db, p.coll, "viewer");
  const sp = req.nextUrl.searchParams;
  const afterText = sp.get("after");
  let after: unknown;
  if (afterText) {
    try { after = (EJSON.parse(afterText, { relaxed: false }) as { id: unknown }).id; } catch { throw badRequest("Invalid page cursor"); }
  }
  return findPage(coll, {
    filter: sp.get("filter") ?? undefined,
    project: sp.get("project") ?? undefined,
    sort: sp.get("sort") ?? undefined,
    collation: sp.get("collation") ?? undefined,
    skip: Number(sp.get("skip") ?? 0),
    limit: Number(sp.get("limit") ?? 20),
    maxTimeMS: sp.get("maxTimeMS") ? Number(sp.get("maxTimeMS")) : undefined,
    after,
  });
});
