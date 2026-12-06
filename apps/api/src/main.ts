// Starts the API: settings, then the database pool, the model client, and the cursor key,
// then the routes.

import { randomBytes } from "node:crypto";
import Fastify from "fastify";
import { api } from "./app.ts";
import { authenticator } from "./auth.ts";
import { createPool } from "./db/index.ts";
import { readEnv } from "./env.ts";
import { createModelClient } from "./model/index.ts";
import { cursors } from "./query/cursor.ts";

const env = readEnv(Bun.env);
const app = Fastify({ logger: true });
const pool = createPool(env.DATABASE_URL);
app.addHook("onClose", () => pool.end());

if (!env.CURSOR_SECRET) {
  app.log.warn("CURSOR_SECRET is not set: using a random one, so cursors won't survive a restart");
}
await app.register(api, {
  prefix: "/api",
  pool,
  authenticate: authenticator(env.API_KEYS),
  model: createModelClient(env, app.log),
  cursors: cursors(env.CURSOR_SECRET ?? randomBytes(32).toString("hex")),
});
await app.listen({ port: env.PORT });
