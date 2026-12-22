import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4100),
  DATABASE_URL: z.string().url(),
  /** The frontend's address. Leave empty to allow any origin (see lib/origins.ts). */
  WEB_URL: z.union([z.string().url(), z.literal("")]).default(""),
  API_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  GOOGLE_CLIENT_ID: z.string().optional().default(""),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(""),
  SMTP_URL: z.string().optional().default(""),
  MAIL_FROM: z.string().default("Folio <no-reply@folio.local>"),
  /** Set to "false" to turn off local embeddings (meaning-based search). */
  EMBEDDINGS: z.enum(["true", "false"]).default("true"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment variables:");
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}

export const env = parsed.data;
