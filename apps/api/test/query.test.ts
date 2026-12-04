import { describe, expect, test } from "bun:test";
import type { BoundFilter } from "@app/shared";
import { cursors } from "../src/query/cursor.ts";
import { interpretation } from "../src/query/interpretation.ts";
import { compileWhere, newScope } from "../src/query/where.ts";
import { entities } from "../src/registry/index.ts";

const ORG = "0c337ce6-e04d-4c56-9974-92230a99c8c3";
const VEHICLE = "e03d29e3-d793-47dc-a66e-f4486f16fb49";

const notValuedSinceMarch: BoundFilter = {
  entity: "asset",
  where: {
    relation: "holdings",
    quantifier: "exists",
    where: {
      and: [
        {
          field: "vehicle",
          op: "eq",
          value: { record: { id: VEHICLE, type: "vehicle", name: "Alder Holdings LLC" } },
        },
        { not: { field: "latest_mark_date", op: "after", value: { date: "2026-03-31" } } },
      ],
    },
  },
};

describe("compiling a where tree", () => {
  const scope = newScope(ORG);
  const root = scope.alias();
  const where = notValuedSinceMarch.where;
  if (!where) throw new Error("The filter has a where");
  const { text, values } = compileWhere(where, entities.asset, root, scope).toQuery();

  test("sends every value as a parameter, never as SQL text", () => {
    expect(values).toEqual([ORG, VEHICLE, "2026-03-31"]);
    expect(text).not.toContain(VEHICLE);
    expect(text).not.toContain("2026");
  });

  test("scopes each related table to the organization and keeps unknowns under not", () => {
    expect(text).toStartWith("EXISTS (SELECT 1 FROM holdings t1 JOIN holding_metrics t1_m");
    expect(text).toContain("t1.organization_id = $1");
    expect(text).toContain("(t1_m.latest_mark_date > $3) IS NOT TRUE");
  });
});

describe("cursors", () => {
  const pages = cursors("a secret that is only for these tests");
  const cursor = pages.sign(ORG, notValuedSinceMarch, ["Acme Robotics", "some-id"]);

  test("read back with the same organization and filter, however its keys are ordered", () => {
    const reordered = JSON.parse(
      JSON.stringify({ where: notValuedSinceMarch.where, entity: "asset" }),
    );
    expect(pages.read(ORG, reordered, cursor)).toEqual(["Acme Robotics", "some-id"]);
  });

  test("are refused with another filter, another organization, or a changed position", () => {
    const otherOrg = "859fe279-b298-4f14-ba99-7bc4d2c6d280";
    const [, signature] = cursor.split(".");
    const moved = `${Buffer.from('["Zeta"]').toString("base64url")}.${signature}`;
    expect(pages.read(ORG, { entity: "asset" }, cursor)).toBeUndefined();
    expect(pages.read(otherOrg, notValuedSinceMarch, cursor)).toBeUndefined();
    expect(pages.read(ORG, notValuedSinceMarch, moved)).toBeUndefined();
  });
});

describe("the interpretation", () => {
  test("writes an amount with its digits grouped, as the page does", () => {
    const cost = (value: string): BoundFilter => ({
      entity: "asset",
      where: { field: "cost", op: "gte", value },
    });
    expect(interpretation(cost("50000000"))).toBe(
      "Assets where cost (USD) is at least USD 50,000,000",
    );
    expect(interpretation(cost("1250000.50"))).toBe(
      "Assets where cost (USD) is at least USD 1,250,000.50",
    );
    expect(interpretation(cost("500"))).toBe("Assets where cost (USD) is at least USD 500");
  });
});
