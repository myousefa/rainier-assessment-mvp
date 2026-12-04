import { describe, expect, test } from "bun:test";
import { parseDevOrgs } from "./devOrgs.ts";

describe("parseDevOrgs", () => {
  test("reads name:key pairs in order", () => {
    expect(
      parseDevOrgs("Alder Family Office:alder-dev-key,Birchwood Endowment:birchwood-dev-key"),
    ).toEqual([
      { name: "Alder Family Office", key: "alder-dev-key" },
      { name: "Birchwood Endowment", key: "birchwood-dev-key" },
    ]);
  });

  test("trims spaces around names and keys", () => {
    expect(parseDevOrgs(" Alder : alder-dev-key , ")).toEqual([
      { name: "Alder", key: "alder-dev-key" },
    ]);
  });

  test("splits at the last colon, so a name may contain one", () => {
    expect(parseDevOrgs("Alder: East:alder-east-key")).toEqual([
      { name: "Alder: East", key: "alder-east-key" },
    ]);
  });

  test("skips incomplete pairs and reads nothing from an empty value", () => {
    expect(parseDevOrgs("no-colon,:key-only,Name only:,")).toEqual([]);
    expect(parseDevOrgs("")).toEqual([]);
  });
});
