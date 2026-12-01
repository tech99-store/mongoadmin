import { z } from "zod";

export const connectionInput = z.object({
  name: z.string().trim().min(1).max(80),
  uri: z.string().trim().regex(/^mongodb(\+srv)?:\/\//, "Must start with mongodb:// or mongodb+srv://"),
  environment: z.enum(["production", "staging", "development"]).default("development"),
  color: z.string().trim().max(20).default("none"),
});
