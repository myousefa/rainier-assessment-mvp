import { describe, expect, test } from "bun:test";
import type { BoundFilter, FilterDraft } from "@app/shared";
import { checkBoundFields, checkDraftFields } from "../src/filter/check-fields.ts";
import { formatCheckError } from "../src/filter/errors.ts";

const errorsOf = (draft: FilterDraft) => {
  const result = checkDraftFields(draft);
  return result.ok ? [] : result.errors.map(formatCheckError);
};

describe("field-list checks", () => {
  test("stores enum values in their canonical form and rejects unknown ones", () => {
    const draft: FilterDraft = {
      entity: "asset",
      where: {
        and: [
          { field: "strategy", op: "eq", value: "Real estate" },
          { field: "country", op: "in", value: ["UK", "Germany"] },
        ],
      },
      mentions: [],
      unapplied: [],
    };
    expect(checkDraftFields(draft)).toMatchObject({
      ok: true,
      value: {
        where: {
          and: [{ value: "real_estate" }, { value: ["GB", "DE"] }],
        },
      },
    });

    expect(
      errorsOf({ ...draft, where: { field: "strategy", op: "eq", value: "realestate" } }),
    ).toEqual([
      '[enum] at where.value: "realestate" is not a valid strategy. ' +
        "Allowed: venture, growth, buyout, credit, real_estate, infrastructure, secondaries",
    ]);
  });

  test("names the field, operator, and mention problems by path", () => {
    expect(
      errorsOf({
        entity: "fund",
        where: {
          and: [
            { field: "irr", op: "gte", value: 15 },
            { field: "strategy", op: "gt", value: "buyout" },
            { field: "manager", op: "eq", value: { ref: "m2" } },
          ],
        },
        mentions: [{ id: "m1", text: "Kestrel Partners", types: ["firm"] }],
        unapplied: [],
      }),
    ).toEqual([
      '[field] at where.and[0].field: "irr" is not a field of fund. Fields: strategy, ' +
        "geography, status, vintage_year, target_size, net_irr, net_irr_as_of, manager",
      "[op] at where.and[1].op: gt does not apply to strategy (enum). Allowed: eq, in",
      '[ref] at where.and[2].value: "m2" is not a declared mention',
      '[ref] at mentions[0]: mention m1 ("Kestrel Partners") is not used by any condition',
    ]);
  });

  test("accepts the deepest brief sentence: founders of companies in our portfolio", () => {
    const result = checkDraftFields({
      entity: "person",
      where: {
        relation: "relationships",
        quantifier: "exists",
        where: {
          and: [
            { field: "kind", op: "eq", value: "founded" },
            {
              relation: "related_asset",
              quantifier: "exists",
              where: {
                and: [
                  { field: "kind", op: "eq", value: "company" },
                  { field: "is_held", op: "eq", value: true },
                ],
              },
            },
          ],
        },
      },
      mentions: [],
      unapplied: [],
    });
    expect(result.ok).toBe(true);
  });

  test("compares money only in one fixed currency, as a decimal string", () => {
    const errors = (filter: BoundFilter) => {
      const result = checkBoundFields(filter);
      return result.ok ? [] : result.errors.map(formatCheckError);
    };
    const cost = (value: number | string): BoundFilter => ({
      entity: "asset",
      where: { field: "cost", op: "gte", value },
    });

    expect(errors(cost("500000000.50"))).toEqual([]);
    expect(errors(cost(500000000))).toEqual([
      '[value] at where.value: cost takes an amount as a decimal string, such as "500000000"',
    ]);
    expect(
      errors({ entity: "fund", where: { field: "target_size", op: "gt", value: "500000000" } }),
    ).toEqual([
      "[op] at where.op: gt does not apply to target_size (money). Allowed: is_null, is_not_null",
    ]);
  });
});
