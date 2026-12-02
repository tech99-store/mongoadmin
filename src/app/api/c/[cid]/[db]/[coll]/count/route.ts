import { route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { countDocs } from "@/server/mongo/documents";

type P = { cid: string; db: string; coll: string };

export const GET = route<P>(async (req, p) => {
  const { coll } = await collScope(p.cid, p.db, p.coll, "viewer");
  return countDocs(coll, req.nextUrl.searchParams.get("filter") ?? undefined, req.nextUrl.searchParams.get("exact") === "1");
});
