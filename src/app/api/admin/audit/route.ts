import { route } from "@/server/http/handler";
import { requireAdmin } from "@/server/auth/access";
import { listAudit } from "@/server/audit/audit";

export const GET = route(async (req) => {
  await requireAdmin();
  const before = req.nextUrl.searchParams.get("before");
  return { entries: listAudit(200, before ? Number(before) : undefined) };
});
