// The API against the database, through its routes: the brief's sentences for both
// organizations, isolation, and cursors. Run with `bun run test:api`. It needs the database
// (`bun run db:up && bun run db:reset`), so its name keeps it out of a plain `bun test`.
// The fake model answers from recordings, so no model is called.

import { afterAll, expect, test } from "bun:test";
import type { BoundFilter, Page, RecordsResponse, SearchResponse } from "@app/shared";
import Fastify from "fastify";
import { api } from "../src/app.ts";
import { authenticator } from "../src/auth.ts";
import { createPool, raw, sql, withOrg } from "../src/db/index.ts";
import { fakeModelClient } from "../src/model/fake.ts";
import { BRIEF_SENTENCES } from "../src/model/recordings.ts";
import { cursors } from "../src/query/cursor.ts";
import { requireEnv } from "./env.ts";

const ALDER = "alder";
const BIRCHWOOD = "birchwood";
const ALDER_ID = "0c337ce6-e04d-4c56-9974-92230a99c8c3";

const pool = createPool(requireEnv("DATABASE_URL"));
const app = Fastify();
await app.register(api, {
  prefix: "/api",
  pool,
  authenticate: authenticator([
    { key: ALDER, orgId: ALDER_ID },
    { key: BIRCHWOOD, orgId: "859fe279-b298-4f14-ba99-7bc4d2c6d280" },
  ]),
  model: fakeModelClient(),
  cursors: cursors("a secret for the integration tests only"),
});
afterAll(async () => {
  await app.close();
  await pool.end();
});

async function post<T>(key: string, url: string, body: unknown) {
  const response = await app.inject({
    method: "POST",
    url,
    headers: { authorization: `Bearer ${key}` },
    payload: body as object,
  });
  return { status: response.statusCode, body: response.json<T>() };
}

/** Every row of a search's result, page by page, each row once. */
async function allNames(key: string, filter: BoundFilter, first: Page): Promise<string[]> {
  const names: string[] = [];
  const ids = new Set<string>();
  let page: Page | undefined = first;
  while (page) {
    for (const row of page.rows) {
      ids.add(row.id);
      names.push(String(row.values[page.columns[0]?.key ?? ""]));
    }
    const cursor: string | null = page.nextCursor;
    page = cursor
      ? (await post<RecordsResponse>(key, "/api/records", { filter, cursor })).body.page
      : undefined;
  }
  expect(ids.size).toBe(names.length);
  return names.sort();
}

/** A sentence's answer for one organization, the way data-model.md §2 states it. */
async function answer(key: string, sentence: string, form: "count" | "names") {
  const { body } = await post<SearchResponse>(key, "/api/search", { sentence });
  if (body.status === "invalid") return body.names[0]?.problem.replace("_", " ");
  if (body.status !== "ok") throw new Error(`${sentence}: ${body.status}`);
  const names = await allNames(key, body.filter, body.page);
  return form === "count" ? names.length : names;
}

type Golden = number | string[] | string;

/** data-model.md §2: each brief sentence's answer for Alder and for Birchwood, by its start. */
const GOLDEN: [start: string, alder: Golden, birchwood: Golden][] = [
  ["Credit funds", 4, 1],
  ["Software companies", 12, 22],
  [
    "Funds from Kestrel",
    ["Kestrel Growth Fund I", "Kestrel Growth Fund II"],
    ["Kestrel Growth Fund IV"],
  ],
  ["Real estate", 123, 118],
  ["Assets we hold", 18, "not found"],
  ["Trusts", ["Alder Family Trust"], ["Birchwood Pooled Trust"]],
  ["Founders", 1247, 1253],
  ["Firms", 44, 56],
];

function briefSentence(start: string): string {
  const found = BRIEF_SENTENCES.find(({ sentence }) => sentence.startsWith(start));
  if (!found) throw new Error(`No brief sentence starts "${start}"`);
  return found.sentence;
}

for (const { sentence } of BRIEF_SENTENCES) {
  test(sentence, async () => {
    const golden = GOLDEN.find(([start]) => sentence.startsWith(start));
    if (!golden) throw new Error(`No golden answer for "${sentence}"`);
    const [, alder, birchwood] = golden;
    const form = typeof alder === "number" ? "count" : "names";
    expect([await answer(ALDER, sentence, form), await answer(BIRCHWOOD, sentence, form)]).toEqual([
      alder,
      birchwood,
    ]);
  });
}

test("A sentence over 500 characters is a 422 before the model, as typed or once normalized", async () => {
  const sentences = [
    "a".repeat(501),
    // 500 characters as typed, but NFKC turns each one into 18.
    "\uFDFA".repeat(500),
  ];
  const statuses = [];
  for (const sentence of sentences) {
    statuses.push((await post(ALDER, "/api/search", { sentence })).status);
  }
  expect(statuses).toEqual([422, 422]);
});

test("A record from another organization is unknown to /api/records", async () => {
  const kestrel = briefSentence("Funds from Kestrel");
  const { body } = await post<SearchResponse>(BIRCHWOOD, "/api/search", { sentence: kestrel });
  if (body.status !== "ok") throw new Error(`Birchwood's search was ${body.status}`);

  const asAlder = await post(ALDER, "/api/records", { filter: body.filter });
  expect(asAlder.status).toBe(422);
  expect((await post(BIRCHWOOD, "/api/records", { filter: body.filter })).status).toBe(200);
});

test("A value Postgres can't compare is a 422 from /api/records, not a 500", async () => {
  const filters = [
    { entity: "fund", where: { field: "vintage_year", op: "gt", value: 40000 } },
    { entity: "fund", where: { field: "vintage_year", op: "gt", value: -40000 } },
    { entity: "fund", where: { field: "vintage_year", op: "eq", value: 2015.5 } },
    {
      entity: "firm",
      where: { relation: "managed_funds", quantifier: "count", count: { op: "gt", value: 1e20 } },
    },
    {
      entity: "fund",
      where: { field: "net_irr_as_of", op: "before", value: { date: "0000-01-01" } },
    },
  ];
  const statuses = [];
  for (const filter of filters)
    statuses.push((await post(ALDER, "/api/records", { filter })).status);
  expect(statuses).toEqual([422, 422, 422, 422, 422]);
});

test("Paging a sort on a nullable field matches one ordered query, both ways", async () => {
  for (const direction of ["desc", "asc"] as const) {
    const filter: BoundFilter = { entity: "fund", sort: [{ field: "net_irr", direction }] };
    const paged: string[] = [];
    let cursor: string | null | undefined;
    do {
      const { body } = await post<RecordsResponse>(ALDER, "/api/records", { filter, cursor });
      paged.push(...body.page.rows.map((row) => row.id));
      cursor = body.page.nextCursor;
    } while (cursor);

    // Unknown IRRs come last either way, then name and id break ties.
    const all = await withOrg(pool, ALDER_ID, (db) =>
      db.query<{ id: string; net_irr: string | null }>(sql`
        SELECT id, net_irr FROM funds WHERE organization_id = ${db.orgId}
        ORDER BY net_irr ${raw(direction.toUpperCase())} NULLS LAST, name, id`),
    );
    // Enough rows for several pages, with unknowns that span a page boundary.
    expect(all.filter((row) => row.net_irr === null).length).toBeGreaterThan(50);
    expect(paged).toEqual(all.map((row) => row.id));
  }
});

test("A cursor works only with the organization and filter it was made for", async () => {
  const realEstate = briefSentence("Real estate");
  const { body } = await post<SearchResponse>(ALDER, "/api/search", { sentence: realEstate });
  if (body.status !== "ok") throw new Error(`Alder's search was ${body.status}`);
  const cursor = body.page.nextCursor;
  expect(cursor).not.toBeNull();

  const sameFilter = await post(ALDER, "/api/records", { filter: body.filter, cursor });
  const otherFilter = await post(ALDER, "/api/records", { filter: { entity: "asset" }, cursor });
  const otherOrganization = await post(BIRCHWOOD, "/api/records", { filter: body.filter, cursor });
  expect([sameFilter.status, otherFilter.status, otherOrganization.status]).toEqual([
    200, 422, 422,
  ]);
});
