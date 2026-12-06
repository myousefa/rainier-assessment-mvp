// The API's settings, read once at startup (.env.example describes each one). A bad value
// stops the API before it serves anything, instead of failing the first request that needs it.

import { z } from "zod";

/** "key:organization_id" pairs, comma-separated. */
const apiKeys = z
  .string()
  .transform((text) =>
    text.split(",").map((pair) => {
      const [key = "", orgId = ""] = pair.trim().split(":");
      return { key, orgId };
    }),
  )
  .pipe(
    z
      .array(z.object({ key: z.string().min(1), orgId: z.uuid() }))
      .min(1)
      .refine((pairs) => new Set(pairs.map((pair) => pair.key)).size === pairs.length, {
        message: "a key is listed twice",
      }),
  );

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  API_KEYS: apiKeys,
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  // Signs page cursors. Left empty, the API makes one up at startup (see main.ts).
  CURSOR_SECRET: z.preprocess(
    (value) => value || undefined,
    z.string().min(32, "must be at least 32 characters").optional(),
  ),
});

export type Env = z.infer<typeof envSchema>;
export type ApiKey = Env["API_KEYS"][number];

/** Throws naming each bad setting. The message never includes a value: some are secrets. */
export function readEnv(source: Record<string, string | undefined>): Env {
  const parsed = envSchema.safeParse(source);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid settings in .env:\n${problems.join("\n")}`);
}
