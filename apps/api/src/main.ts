// Starts the API: settings, then the database pool and the model client, then the routes.

import Fastify from "fastify";
import { api } from "./app.ts";
import { authenticator } from "./auth.ts";
import { createPool } from "./db/index.ts";
import { readEnv } from "./env.ts";
import { createModelClient } from "./model/index.ts";

const env = readEnv(Bun.env);
const app = Fastify({ logger: true });
const pool = createPool(env.DATABASE_URL);
app.addHook("onClose", () => pool.end());

await app.register(api, {
  prefix: "/api",
  pool,
  authenticate: authenticator(env.API_KEYS),
  model: createModelClient(env, app.log),
});
await app.listen({ port: env.PORT });
