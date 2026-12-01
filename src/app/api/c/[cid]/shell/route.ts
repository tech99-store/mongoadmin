import { z } from "zod";
import { route } from "@/server/http/handler";
import { requireUser, roleFor } from "@/server/auth/access";
import { clientFor } from "@/server/connections/repo";
import { runShell } from "@/server/mongo/shell";
import { assertDbName } from "@/server/mongo/scope";
import { forbidden } from "@/server/http/errors";
import { audit } from "@/server/audit/audit";

type P = { cid: string };

const body = z.object({ db: z.string().min(1), input: z.string().min(1).max(100_000) });

export const POST = route<P>(async (req, p) => {
  const user = await requireUser();
  const b = body.parse(await req.json());
  assertDbName(b.db);
  const role = roleFor(user, p.cid, b.db);
  if (!role) throw forbidden("No access to this database");
  const client = await clientFor(p.cid);
  const res = await runShell((n) => client.db(n), b.db, b.input, role, (d) => roleFor(user, p.cid, d));
  const isRead = /^(show|use)\b|\.(find|findOne|countDocuments|estimatedDocumentCount|distinct|getIndexes|stats|getCollectionNames|version)\(/.test(b.input.trim());
  if (!isRead) await audit({ userId: user.id, userEmail: user.email, action: "shell", connectionId: p.cid, db: b.db, detail: { input: b.input.slice(0, 2000) } });
  return res;
});
