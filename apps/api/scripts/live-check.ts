// The live check: the brief's eight sentences through the real model, then through the same
// routes as the page (/api/search, then /api/records for every further page), for both
// organizations, against the golden answers in data-model.md §2.
//
// Run it with `bun run check:live` from a checkout whose .env sets ANTHROPIC_API_KEY and
// ANTHROPIC_MODEL. The model never sees organization data, so each sentence costs one model call, or two with a repair,
// and the second organization replays the first one's answers. The key is never printed.
// A provider error, such as the JSON Schema being rejected, is printed with its type and message.
// If a further page fails, that organization's check fails with the error, and the run goes on.
// Exits 0 when every check passes, 1 when one fails or the run breaks, and 2 without a key or
// a model name.

import Anthropic from "@anthropic-ai/sdk";
import type {
  BoundFilter,
  ErrorResponse,
  MeResponse,
  Page,
  RecordsResponse,
  SearchResponse,
} from "@app/shared";
import Fastify from "fastify";
import { type Golden, goldenFor } from "../integration/golden.ts";
import { api } from "../src/app.ts";
import { authenticator } from "../src/auth.ts";
import { createPool } from "../src/db/index.ts";
import { readEnv } from "../src/env.ts";
import { anthropicModelClient } from "../src/model/anthropic.ts";
import type { ModelClient, ModelReply } from "../src/model/index.ts";
import { BRIEF_SENTENCES } from "../src/model/recordings.ts";
import { cursors } from "../src/query/cursor.ts";

// The real client is built directly below, so the fake model's recordings can't answer.
const apiKey = Bun.env.ANTHROPIC_API_KEY?.trim();
if (!apiKey) {
  console.error("ANTHROPIC_API_KEY is not set in .env. The live check calls the real model.");
  process.exit(2);
}
// The API falls back to a default model when this is empty; the live check names its model.
const modelName = Bun.env.ANTHROPIC_MODEL;
if (!modelName) {
  console.error(
    "ANTHROPIC_MODEL is not set in .env. The live check calls the model it names " +
      "(.env.example has the API's default).",
  );
  process.exit(2);
}

/** In-process keys for the two organizations: the routes need one, and none leaves this script. */
const ORGANIZATIONS = [
  { key: "alder", orgId: "0c337ce6-e04d-4c56-9974-92230a99c8c3" },
  { key: "birchwood", orgId: "859fe279-b298-4f14-ba99-7bc4d2c6d280" },
];

const env = readEnv(Bun.env);
// The client's own errors tell a cut-off answer from a timeout. They name a status or an
// error, never the key. Printed as they happen, they fall under the sentence being checked.
const modelLog = { info() {}, error: (line: string) => console.log(`   model: ${line}`) };
const model = onceEach(anthropicModelClient({ apiKey, model: modelName }, modelLog));
const pool = createPool(env.DATABASE_URL);
const app = Fastify();
await app.register(api, {
  prefix: "/api",
  pool,
  authenticate: authenticator(ORGANIZATIONS),
  model,
  cursors: cursors(crypto.randomUUID() + crypto.randomUUID()),
});

const names = new Map<string, string>();
for (const { key } of ORGANIZATIONS) {
  names.set(key, (await call<MeResponse>(key, "GET", "/api/me")).organization.name);
}

console.log(`Live check: ${modelName}, the brief's sentences`);
let passed = 0;
let failed = 0;
for (const [i, { sentence }] of BRIEF_SENTENCES.entries()) {
  console.log(`\n${i + 1}. ${sentence}`);
  const results = [];
  for (const { key } of ORGANIZATIONS) results.push(await search(key, sentence));

  console.log(`   repair: ${model.repaired.has(sentence) ? "yes" : "no"}`);
  for (const text of new Set(results.flatMap((result) => result.interpretation ?? []))) {
    console.log(`   interpretation: ${text}`);
  }
  const assumptions = new Set(results.flatMap((result) => result.assumptions ?? []));
  console.log(`   assumptions:${assumptions.size === 0 ? " none" : ""}`);
  for (const assumption of assumptions) console.log(`     - ${assumption}`);

  const golden = goldenFor(sentence);
  results.forEach((result, org) => {
    const expected = golden[org];
    const pass = expected !== undefined && matches(result, expected);
    if (pass) passed++;
    else failed++;
    const name = names.get(ORGANIZATIONS[org]?.key ?? "") ?? "";
    console.log(
      `   ${pass ? "PASS" : "FAIL"}  ${name}: ${result.status}, ${show(result.answer)}` +
        ` (expected ${show(expected)})`,
    );
    for (const line of result.details ?? []) console.log(`         ${line}`);
  });
  const providerError = model.errors.get(sentence);
  if (providerError) {
    console.log(
      `   provider error: ${providerError.type ?? providerError.name}` +
        `${providerError.status ? ` (HTTP ${providerError.status})` : ""}`,
    );
    console.log(`     ${providerError.apiMessage ?? providerError.message}`);
  }
}

console.log(
  `\nSummary: ${passed} PASS, ${failed} FAIL across ${passed + failed} checks; ` +
    `${model.calls} model calls, ${model.repaired.size} with a repair.`,
);
await app.close();
await pool.end();
process.exit(failed > 0 ? 1 : 0);

// ---- One organization's answer -----------------------------------------------------------

type Result = {
  status: string;
  answer: number | string[] | string;
  interpretation?: string;
  assumptions?: string[];
  /** Why there are no rows: the rejection's problems, or the error. */
  details?: string[];
};

async function search(key: string, sentence: string): Promise<Result> {
  const response = await app.inject({
    method: "POST",
    url: "/api/search",
    headers: { authorization: `Bearer ${key}` },
    payload: { sentence },
  });
  const body = response.json();
  if (response.statusCode !== 200) {
    return {
      status: `HTTP ${response.statusCode}`,
      answer: "no rows",
      details: [body.error?.message],
    };
  }
  const result = body as SearchResponse;
  switch (result.status) {
    case "ok":
    case "partial": {
      const shown = { interpretation: result.interpretation, assumptions: result.assumptions };
      try {
        const rows = await allRowNames(key, result.filter, result.page);
        return { status: result.status, answer: rows, ...shown };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return { status: "paging failed", answer: "no rows", ...shown, details: [reason] };
      }
    }
    case "invalid":
      return {
        status: result.status,
        answer: result.names.map((name) => name.problem.replace("_", " ")).join(", "),
        details: result.names.map((name) => `"${name.text}": ${name.problem}`),
      };
    default:
      return { status: result.status, answer: "no rows", details: result.problems };
  }
}

/** The name of every row, page by page through /api/records as the page fetches them. */
async function allRowNames(key: string, filter: BoundFilter, first: Page): Promise<string[]> {
  const rows: string[] = [];
  let page: Page | undefined = first;
  while (page) {
    const nameKey = page.columns[0]?.key ?? "";
    rows.push(...page.rows.map((row) => String(row.values[nameKey])));
    const cursor: string | null = page.nextCursor;
    page = cursor
      ? (await call<RecordsResponse>(key, "POST", "/api/records", { filter, cursor })).page
      : undefined;
  }
  return rows.sort();
}

async function call<T>(key: string, method: "GET" | "POST", url: string, body?: object) {
  const response = await app.inject({
    method,
    url,
    headers: { authorization: `Bearer ${key}` },
    ...(body && { payload: body }),
  });
  if (response.statusCode !== 200) {
    const { error } = response.json<ErrorResponse>();
    throw new Error(`${url}: HTTP ${response.statusCode} ${error?.code}: ${error?.message}`);
  }
  return response.json<T>();
}

/**
 * The golden answers assume every phrase was applied, so rows pass only from an `ok` answer,
 * never a `partial` one: a count against the number of rows, names against the rows' names.
 * "not found" passes only as an `invalid` answer.
 */
function matches({ status, answer }: Result, expected: Golden): boolean {
  if (expected === "not found") return status === "invalid" && answer === expected;
  if (status !== "ok") return false;
  if (typeof expected === "number") return Array.isArray(answer) && answer.length === expected;
  return JSON.stringify(answer) === JSON.stringify(expected);
}

function show(value: Result["answer"] | Golden | undefined): string {
  if (Array.isArray(value)) {
    const rows = `${value.length} ${value.length === 1 ? "row" : "rows"}`;
    return value.length <= 3 ? `${rows}: ${value.join(", ")}` : rows;
  }
  return String(value);
}

// ---- The model, called once per distinct request ------------------------------------------

/**
 * The real client, asked each distinct request once: the second organization's search sends
 * the same sentence, and the same repair if one is needed, so it replays the first one's
 * answers. Also notes which sentences needed a repair and the provider's errors.
 */
function onceEach(client: ModelClient) {
  const replies = new Map<string, Promise<ModelReply>>();
  const repaired = new Set<string>();
  const errors = new Map<string, InstanceType<typeof Anthropic.APIError>>();
  let calls = 0;

  const reply = (request: Parameters<ModelClient["reply"]>[0]): Promise<ModelReply> => {
    const key = JSON.stringify(request);
    const known = replies.get(key);
    if (known) return known;
    calls++;
    if (request.repair) repaired.add(request.sentence);
    const answer = client.reply(request);
    // The client wraps the provider's error; its cause has the type and message to show.
    answer.catch((error: unknown) => {
      const cause = error instanceof Error ? error.cause : undefined;
      if (cause instanceof Anthropic.APIError) errors.set(request.sentence, cause);
    });
    replies.set(key, answer);
    return answer;
  };

  return {
    reply,
    repaired,
    errors,
    get calls() {
      return calls;
    },
  };
}
