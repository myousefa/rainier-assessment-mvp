import { expect, test } from "bun:test";
import { authenticator } from "../src/auth.ts";

const ALDER = "0c337ce6-e04d-4c56-9974-92230a99c8c3";
const BIRCHWOOD = "859fe279-b298-4f14-ba99-7bc4d2c6d280";

const authenticate = authenticator([
  { key: "alder-key", orgId: ALDER },
  { key: "birchwood-key", orgId: BIRCHWOOD },
]);

test("a Bearer header with a known key finds that key's organization", () => {
  expect(authenticate("Bearer alder-key")).toBe(ALDER);
  expect(authenticate("bearer  alder-key")).toBe(ALDER);
  expect(authenticate("Bearer birchwood-key")).toBe(BIRCHWOOD);
});

test("anything else finds no organization", () => {
  for (const header of [
    undefined,
    "",
    "Bearer",
    "Bearer ",
    "Basic alder-key",
    "alder-key",
    "Bearer unknown-key",
    "Bearer alder",
    "Bearer alder-key birchwood-key",
  ]) {
    expect(authenticate(header)).toBeUndefined();
  }
});
