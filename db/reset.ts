// Rebuilds the local database from nothing: drops it, runs every migration in order, creates the
// API's login role, and loads sample-data/. Safe to run any number of times.
// psql runs inside the db container (see docker-compose.yml), so the host needs only Docker.
import { $ } from "bun";

const { DATABASE_URL } = Bun.env;
if (!DATABASE_URL) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");

// The API's credentials live only in .env; the login role is created to match them.
const app = new URL(DATABASE_URL);
const appUser = decodeURIComponent(app.username);
const appPassword = decodeURIComponent(app.password);

const migrations = Array.from(
  new Bun.Glob("*.sql").scanSync(`${import.meta.dir}/migrations`),
).sort();

const script = `
DROP DATABASE IF EXISTS rainier WITH (FORCE);
DROP ROLE IF EXISTS :"app_user";
DROP ROLE IF EXISTS rainier_query;
CREATE DATABASE rainier;
\\connect rainier

${migrations.map((file) => `\\i /db/migrations/${file}`).join("\n")}

-- The login role owns nothing, cannot bypass row-level security, and has no privileges of its
-- own. NOINHERIT means it reads only after SET LOCAL ROLE rainier_query (data-model.md §5.5).
CREATE ROLE :"app_user" LOGIN NOINHERIT PASSWORD :'app_password' IN ROLE rainier_query;

\\i /db/load.sql
`;

const started = performance.now();
const psql = await $`docker compose exec -T -e PGOPTIONS=--client-min-messages=warning db \
  psql -U postgres -d postgres -q -v ON_ERROR_STOP=1 \
  -v app_user=${appUser} -v app_password=${appPassword} < ${new Response(script)}`
  .cwd(`${import.meta.dir}/..`)
  .nothrow();

if (psql.exitCode !== 0) process.exit(psql.exitCode);
console.log(`Database reset in ${((performance.now() - started) / 1000).toFixed(1)}s`);
