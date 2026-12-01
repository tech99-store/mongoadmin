import { route } from "@/server/http/handler";
import { dangerFlow } from "@/server/danger/flow";

/** Wipe or delete one collection (see dangerFlow for the checks). */
export const POST = route<{ cid: string; db: string; coll: string }>((req, p) => dangerFlow(req, p.cid, p.db, p.coll));
