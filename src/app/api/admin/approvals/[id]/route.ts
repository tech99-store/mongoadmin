import { z } from "zod";
import { route } from "@/server/http/handler";
import { requireAdmin } from "@/server/auth/access";
import { requests, runDanger } from "@/server/danger/service";
import { audit } from "@/server/audit/audit";
import { badRequest, forbidden, notFound } from "@/server/http/errors";

/** Approve (runs it now) or reject a pending wipe / drop request. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const me = await requireAdmin();
  const { decision } = z.object({ decision: z.enum(["approve", "reject"]) }).parse(await req.json());
  const r = requests.get(id);
  if (!r) throw notFound("Request not found");
  if (r.status !== "pending") throw badRequest(`This request is already ${r.status}`);
  if (r.user_id === me.id && !me.is_super_admin) throw forbidden("Another admin must approve your own request");
  const base = { userId: me.id, userEmail: me.email, connectionId: r.connection_id, db: r.db, coll: r.coll ?? undefined };
  const kind = r.coll ? "collection" : "database";
  if (decision === "reject") {
    requests.decide(id, "rejected", me.email);
    await audit({ ...base, action: `${kind}.${r.action}.rejected`, detail: { requestId: id, requestedBy: r.user_email } });
    return { status: "rejected" };
  }
  requests.decide(id, "approved", me.email);
  try {
    const out = await runDanger(r.connection_id, r.db, r.action, r.coll);
    requests.decide(id, "done", me.email);
    await audit({ ...base, action: `${kind}.${r.action}`, detail: { requestId: id, requestedBy: r.user_email, ...out } });
    return { status: "done", ...out };
  } catch (e) {
    requests.decide(id, "failed", me.email, (e as Error).message);
    throw e;
  }
});
