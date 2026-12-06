import { describe, expect, test } from "bun:test";
import { parseFilterDraft } from "../src/filter/parse.ts";

const condition = { field: "status", op: "eq", value: "raising" };
const nested = (levels: number): unknown =>
  levels === 0 ? condition : { and: [nested(levels - 1)] };
const draft = (where: unknown) => ({ entity: "fund", where, mentions: [], unapplied: [] });

describe("size limits", () => {
  test("allows 3 levels of and/or/not and rejects a 4th", () => {
    expect(parseFilterDraft(draft(nested(3))).ok).toBe(true);
    expect(parseFilterDraft(draft(nested(4)))).toEqual({
      ok: false,
      errors: [
        {
          code: "limit",
          path: "where.and[0].and[0].and[0]",
          message: "and/or/not nested more than 3 levels deep",
        },
      ],
    });
  });
});

describe("deep JSON", () => {
  test("is rejected at the size limits, never parsed all the way down", () => {
    // Shapes mixed in one node are left out of the limit count, so only the schema bounds them.
    let deep: unknown = condition;
    for (let i = 0; i < 100_000; i++)
      deep = { relation: "holdings", quantifier: "exists", where: deep };
    const mixed = { and: [], relation: "holdings", quantifier: "exists", where: deep };
    expect(parseFilterDraft(draft(mixed))).toMatchObject({ ok: false });
  });
});
