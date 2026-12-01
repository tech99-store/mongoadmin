import { z } from "zod";
import { route } from "@/server/http/handler";
import { requireAdmin } from "@/server/auth/access";
import { testUri } from "@/server/connections/repo";
import { badRequest } from "@/server/http/errors";

export const POST = route(async (req) => {
  await requireAdmin();
  const { uri } = z.object({ uri: z.string().regex(/^mongodb(\+srv)?:\/\//) }).parse(await req.json());
  try {
    return await testUri(uri);
  } catch (e) {
    throw badRequest(`Could not connect: ${e instanceof Error ? e.message : String(e)}`);
  }
});
