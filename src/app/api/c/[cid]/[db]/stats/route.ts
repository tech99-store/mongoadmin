import { route } from "@/server/http/handler";
import { dbScope } from "@/server/mongo/scope";
import { dbStats } from "@/server/mongo/analysis";

type P = { cid: string; db: string };

export const GET = route<P>(async (_req, p) => {
  const s = await dbScope(p.cid, p.db, "viewer");
  return dbStats(s.db);
});
