import { route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { exportStream } from "@/server/mongo/transfer";
import { audit } from "@/server/audit/audit";

type P = { cid: string; db: string; coll: string };

export const GET = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "viewer");
  const sp = req.nextUrl.searchParams;
  const format = sp.get("format") === "csv" ? "csv" : "json";
  const fields = sp.get("fields")?.split(",").map((f) => f.trim()).filter(Boolean);
  const stream = exportStream(s.coll, {
    format,
    filter: sp.get("filter") ?? undefined,
    project: sp.get("project") ?? undefined,
    sort: sp.get("sort") ?? undefined,
    limit: Number(sp.get("limit") ?? 0),
    fields,
  });
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "export", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: { format, filter: sp.get("filter") } });
  const fname = `${s.dbName}.${s.collName}.${format}`.replace(/[^\w.-]/g, "_");
  return new Response(stream, {
    headers: {
      "content-type": format === "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${fname}"`,
      "cache-control": "no-store",
    },
  });
});
