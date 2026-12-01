import { route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { findPage } from "@/server/mongo/documents";

type P = { cid: string; db: string; coll: string };

export const GET = route<P>(async (req, p) => {
  const { coll } = await collScope(p.cid, p.db, p.coll, "viewer");
  const sp = req.nextUrl.searchParams;
  return findPage(coll, {
    filter: sp.get("filter") ?? undefined,
    project: sp.get("project") ?? undefined,
    sort: sp.get("sort") ?? undefined,
    collation: sp.get("collation") ?? undefined,
    skip: Number(sp.get("skip") ?? 0),
    limit: Number(sp.get("limit") ?? 20),
    maxTimeMS: sp.get("maxTimeMS") ? Number(sp.get("maxTimeMS")) : undefined,
  });
});
