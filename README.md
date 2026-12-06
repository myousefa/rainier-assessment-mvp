# Sentence → Library records (MVP)

Type a sentence such as *"Funds from Kestrel Partners with a net IRR of at least 15%"* and get back the matching Library records for your organization only.

- **Design:** [docs/design.md](docs/design.md): how a sentence becomes a query, isolation, and what the MVP leaves out
- **Data model:** [docs/data-model.md](docs/data-model.md): data findings, schema, and golden answers
- **HTTP API:** [docs/api.md](docs/api.md)
- **The page:** [docs/ui.md](docs/ui.md): wireframes of each state, and the API call behind each part

## Quick start

Needs [Bun](https://bun.sh) and Docker.

```sh
bun install
cp .env.example .env        # add ANTHROPIC_API_KEY for live model calls
bun run db:up               # Postgres 16 in Docker
bun run db:reset            # migrate and load sample-data/
bun run db:check            # golden answers and isolation, as the API's role
bun run test:api            # the API's routes against the database, with recorded model answers
bun run dev:api             # http://localhost:3001
bun run dev:web             # http://localhost:5173
```

## Layout

| Path | What |
|---|---|
| `apps/api` | Fastify API: model call, checks, name lookup, SQL compiler |
| `apps/web` | React + Vite page |
| `packages/shared` | Types shared by the API and the page |
| `db` | SQL migrations and the sample-data loader |

## Scripts

| Script | What |
|---|---|
| `bun test` | Unit tests |
| `bun run lint` | Biome lint and format check |
| `bun run typecheck` | TypeScript, every package |
| `bun run db:up` / `db:down` | Start or stop Postgres in Docker |
| `bun run db:reset` | Drop and rebuild the database: migrations, roles, sample data |
| `bun run db:check` | The database's test: golden answers and isolation, as the API's role |
| `bun run test:api` | The API's integration test: the brief's sentences for both organizations through `/api/search` and `/api/records`, isolation, cursors, and name lookup. Needs the database; the model's answers are recorded, so it needs no API key |
| `bun run check:live` | The brief's eight sentences through the real model and the API's routes, for both organizations, against the golden answers, with PASS/FAIL per organization. Needs `ANTHROPIC_API_KEY` in `.env` and refuses to run without it. Makes about 8 live model calls: one per sentence, two when a repair is needed |
