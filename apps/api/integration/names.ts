// The name resolver against the database (design.md §5). Run with `bun run test:api`.

import { afterAll, expect, test } from "bun:test";
import type { Entity } from "@app/shared";
import { createPool, withOrg } from "../src/db/index.ts";
import { resolveName } from "../src/names/resolve.ts";
import { requireEnv } from "./env.ts";

const ALDER = "0c337ce6-e04d-4c56-9974-92230a99c8c3";
const BIRCHWOOD = "859fe279-b298-4f14-ba99-7bc4d2c6d280";

const pool = createPool(requireEnv("DATABASE_URL"));
afterAll(() => pool.end());

const resolve = (orgId: string, text: string, type: Entity = "vehicle") =>
  withOrg(pool, orgId, (db) => resolveName(db, text, type));

test('One clear match: "Kestrel Partners" is found, not Kestrel Capital Partners', async () => {
  expect(await resolve(ALDER, "Kestrel Partners", "firm")).toMatchObject({
    found: true,
    record: { type: "firm", name: "Kestrel Partners" },
    alternatives: [],
  });
});

test('Several matches: Alder\'s two people named "Dana Reyes" are told apart by city', async () => {
  expect(await resolve(ALDER, "Dana Reyes", "person")).toMatchObject({
    found: false,
    problem: "ambiguous",
    candidates: [
      { name: "Dana Reyes", detail: "Boston · United States" },
      { name: "Dana Reyes", detail: "New York · United States" },
    ],
  });
});

test('No match: "Kestrel Growth Fund I" never finds Fund IV, which is suggested first', async () => {
  const result = await resolve(BIRCHWOOD, "Kestrel Growth Fund I", "fund");
  expect(result).toMatchObject({ found: false, problem: "not_found" });
  expect(result.found ? undefined : result.candidates[0]?.name).toBe("Kestrel Growth Fund IV");
});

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

test("The exact name ignores punctuation and spaces, so a dotted legal form picks one", async () => {
  for (const typed of ["Alder Quarry L.P.", "Alder Quarry, LP", "alder quarry lp"]) {
    expect(await resolve(ALDER, typed)).toMatchObject({
      found: true,
      record: { type: "vehicle", name: "Alder Quarry LP" },
      alternatives: [{ name: "Alder Quarry Trust" }],
    });
  }
});

test("Birchwood can't see Alder's vehicle", async () => {
  expect(await resolve(BIRCHWOOD, "Alder Holdings")).toEqual({
    found: false,
    problem: "not_found",
    candidates: [],
  });
});
