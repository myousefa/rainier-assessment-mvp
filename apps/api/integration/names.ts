// The name resolver against the database (design.md §5). Run with `bun run test:api`.

import { afterAll, expect, test } from "bun:test";
import { createPool, withOrg } from "../src/db/index.ts";
import { resolveName } from "../src/names/resolve.ts";

const ALDER = "0c337ce6-e04d-4c56-9974-92230a99c8c3";
const BIRCHWOOD = "859fe279-b298-4f14-ba99-7bc4d2c6d280";

const pool = createPool(Bun.env.DATABASE_URL ?? "");
afterAll(() => pool.end());

const resolve = (orgId: string, text: string) =>
  withOrg(pool, orgId, (db) => resolveName(db, orgId, text, "vehicle"));

test('"Alder Quarry" is ambiguous: the LP and the Trust share the name without legal form', async () => {
  expect(await resolve(ALDER, "Alder Quarry")).toMatchObject({
    found: false,
    problem: "ambiguous",
    candidates: [
      { name: "Alder Quarry LP", detail: "Limited partnership · US-DE" },
      { name: "Alder Quarry Trust", detail: "Trust · US-DE" },
    ],
  });
});

test("The exact name wins, ignoring case, and the near name is listed", async () => {
  expect(await resolve(ALDER, "alder quarry trust")).toMatchObject({
    found: true,
    record: { type: "vehicle", name: "Alder Quarry Trust" },
    alternatives: [{ name: "Alder Quarry LP" }],
  });
});

test("Birchwood can't see Alder's vehicle", async () => {
  expect(await resolve(BIRCHWOOD, "Alder Holdings")).toEqual({
    found: false,
    problem: "not_found",
    candidates: [],
  });
});
