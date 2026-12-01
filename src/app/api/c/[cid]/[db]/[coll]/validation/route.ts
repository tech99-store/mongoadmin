import { z } from "zod";
import type { Document } from "mongodb";
import { route } from "@/server/http/handler";
import { collScope } from "@/server/mongo/scope";
import { getValidation, setValidation, testValidation } from "@/server/mongo/analysis";
import { shellValue } from "@/server/mongo/parse";
import { audit } from "@/server/audit/audit";

type P = { cid: string; db: string; coll: string };

export const GET = route<P>(async (_req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "viewer");
  return getValidation(s.db, s.collName);
});

const body = z.object({
  validator: z.string(),
  validationLevel: z.enum(["off", "strict", "moderate"]),
  validationAction: z.enum(["error", "warn"]),
});

/** Save rules (admin). */
export const PUT = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "admin");
  const b = body.parse(await req.json());
  const validator = await shellValue<Document>(b.validator, "validator");
  const res = await setValidation(s.db, s.collName, { validator, validationLevel: b.validationLevel, validationAction: b.validationAction });
  await audit({ userId: s.user.id, userEmail: s.user.email, action: "validation.update", connectionId: p.cid, db: s.dbName, coll: s.collName, detail: b });
  return res;
});

/** Preview which sample docs pass/fail, without saving. */
export const POST = route<P>(async (req, p) => {
  const s = await collScope(p.cid, p.db, p.coll, "viewer");
  const { validator } = z.object({ validator: z.string() }).parse(await req.json());
  return testValidation(s.coll, await shellValue<Document>(validator, "validator"));
});
