import { route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { importText } from "@/server/mongo/transfer";
import { audit } from "@/server/audit/audit";
import { badRequest } from "@/server/http/errors";

type P = { cid: string; db: string; coll: string };

const MAX_BYTES = 200 * 1024 * 1024;

/** multipart/form-data: file, format (json|csv), stopOnError (true|false) */
export const POST = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "editor");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Choose a file to import");
  if (file.size > MAX_BYTES) throw badRequest("File is larger than 200 MB");
  const format = form.get("format") === "csv" || file.name.toLowerCase().endsWith(".csv") ? "csv" : "json";
  const res = await importText(s.coll, await file.text(), format, { stopOnError: form.get("stopOnError") !== "false" });
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "import", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: { file: file.name, format, ...res, errors: res.errors.length } });
  return res;
});
