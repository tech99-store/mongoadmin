import "server-only";
import path from "node:path";
import { z } from "zod";

const schema = z.object({
  MONGOADMIN_ADMIN_EMAIL: z.email(),
  MONGOADMIN_ADMIN_PASSWORD: z.string().min(8, "MONGOADMIN_ADMIN_PASSWORD must be at least 8 characters"),
  MONGOADMIN_SECRET: z.string().min(32, "MONGOADMIN_SECRET must be at least 32 characters"),
  MONGOADMIN_DATA_DIR: z.string().default("./data"),
  MONGOADMIN_SESSION_HOURS: z.coerce.number().int().positive().default(12),
  NODE_ENV: z.string().default("development"),
  // Optional SMTP, needed only for email one-time codes.
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  SMTP_SECURE: z.enum(["true", "false"]).optional(),
});

export type AppEnv = z.infer<typeof schema> & { dataDir: string; isProd: boolean };

let cached: AppEnv | undefined;

/** Validated server configuration. Fails fast with a readable message on bad env. */
export function env(): AppEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`MongoAdmin configuration is invalid:\n${issues}`);
  }
  cached = {
    ...parsed.data,
    dataDir: path.resolve(parsed.data.MONGOADMIN_DATA_DIR),
    isProd: parsed.data.NODE_ENV === "production",
  };
  return cached;
}
