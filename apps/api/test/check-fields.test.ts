import { describe, expect, test } from "bun:test";
import type { BoundFilter, FilterDraft, Sort, Where } from "@app/shared";
import { checkBoundFields, checkDraftFields } from "../src/filter/check-fields.ts";
import { checkAgainstSentence } from "../src/filter/check-sentence.ts";
import { type CheckResult, formatCheckError } from "../src/filter/errors.ts";
import { parseBoundFilter } from "../src/filter/parse.ts";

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
      "[value] at where.value: cost takes an amount as a string with up to 15 digits and at " +
        'most 2 decimal places, such as "500000000" or "1250.50"',
    ]);
    expect(
      errors({ entity: "fund", where: { field: "target_size", op: "gt", value: "500000000" } }),
    ).toEqual([
      "[op] at where.op: gt does not apply to target_size (money). Allowed: is_null, is_not_null",
    ]);

    // A draft never compares money: an amount in a sentence is outside the filter language.
    for (const value of [500, "500000000"]) {
      expect(
        errorsOf({
          entity: "asset",
          where: { field: "cost", op: "gt", value },
          mentions: [],
          unapplied: [],
        }),
      ).toEqual([
        "[value] at where.value: cost can't be compared with an amount from a sentence. " +
          "Leave the condition out and list the phrase in unapplied.",
      ]);
    }
  });
});

/** Where each error is, and what kind: enough to see that the check caught it. */
const placesOf = (result: CheckResult<unknown>) =>
  result.ok ? [] : result.errors.map((error) => `${error.code} ${error.path}`);

describe("filters from outside: the model's draft and the page's bound filter", () => {
  test('a name such as "constructor" or "__proto__" is no field, relation, or sort key', () => {
    // Plain objects inherit these names, so a lookup that reads through the prototype finds them.
    const where: Where<boolean> = {
      and: [
        { field: "constructor", op: "eq", value: true },
        { relation: "__proto__", quantifier: "exists" },
        {
          relation: "constructor",
          quantifier: "exists",
          where: { field: "toString", op: "is_null" },
        },
      ],
    };
    const sort: Sort[] = [
      { field: "__proto__", direction: "asc" },
      { field: "toString", direction: "desc" },
    ];
    const expected = [
      "field where.and[0].field",
      "relation where.and[1].relation",
      "relation where.and[2].relation",
      "field sort[0].field",
      "field sort[1].field",
    ];

    const bound = parseBoundFilter({ entity: "fund", where, sort });
    expect(bound.ok).toBe(true);
    if (bound.ok) expect(placesOf(checkBoundFields(bound.value))).toEqual(expected);

    // The draft path also runs the sentence check, which walks the same tree.
    const draft: FilterDraft = { entity: "fund", where, sort, mentions: [], unapplied: [] };
    expect(placesOf(checkDraftFields(draft))).toEqual(expected);
    expect(() => checkAgainstSentence(draft, "Funds")).not.toThrow();
  });

  test("a bound filter's dates, ranges, and record references are checked before any SQL", () => {
    // The page's filter, through the same two steps /api/records runs: shape, then fields.
    const places = (where: unknown) => {
      const parsed = parseBoundFilter({ entity: "fund", where });
      return placesOf(parsed.ok ? checkBoundFields(parsed.value) : parsed);
    };
    const asOf = (op: string, value: unknown) => places({ field: "net_irr_as_of", op, value });
    const manager = (op: string, value: unknown) => places({ field: "manager", op, value });
    const kestrel = { id: "3b241101-e2bb-4255-8caf-4136c566a962", type: "firm", name: "Kestrel" };

    // during takes a {range} whose from is before its to; before takes one {date}.
    expect(asOf("during", { range: { from: "2022-01-01", to: "2023-01-01" } })).toEqual([]);
    expect(asOf("during", { range: { from: "2023-01-01", to: "2022-01-01" } })).toEqual([
      "value where.value",
    ]);
    expect(asOf("during", { range: {} })).toEqual(["value where.value"]);
    expect(asOf("during", { date: "2022-01-01" })).toEqual(["value where.value"]);
    expect(asOf("before", { date: "2026-03-31" })).toEqual([]);
    expect(asOf("before", { range: { to: "2026-04-01" } })).toEqual(["value where.value"]);
    expect(asOf("before", { date: "2026-02-30" })).toEqual(["shape where.value.date"]);

    // A reference takes a {record} with a uuid. Only the id is input: its type and name are
    // re-read when the id is looked up in the caller's organization.
    expect(manager("eq", { record: kestrel })).toEqual([]);
    expect(manager("eq", { record: { ...kestrel, type: "asset" } })).toEqual([]);
    expect(manager("eq", "Kestrel Partners")).toEqual(["value where.value"]);
    expect(manager("eq", { record: { ...kestrel, id: "k1" } })).toEqual([
      "shape where.value.record.id",
    ]);
    expect(manager("in", [{ record: kestrel }, "Kestrel"])).toEqual(["value where.value[1]"]);
  });

  test("an empty and or or is rejected wherever it sits", () => {
    // An empty `or` matches no record; code that drops empty lists would make it every record.
    const buyout = { field: "strategy", op: "eq", value: "buyout" } as const;
    const cases: [Where<string>, string][] = [
      [{ or: [] }, "shape where.or"],
      [{ and: [buyout, { or: [] }] }, "shape where.and[1].or"],
      [{ not: { and: [] } }, "shape where.not.and"],
      [{ relation: "entities", quantifier: "exists", where: { or: [] } }, "shape where.where.or"],
    ];
    for (const [where, place] of cases) {
      // Drafts: a field-list error, so the model gets its one repair round.
      const draft: FilterDraft = { entity: "fund", where, mentions: [], unapplied: [] };
      expect(placesOf(checkDraftFields(draft))).toEqual([place]);

      const bound = parseBoundFilter({ entity: "fund", where });
      expect(bound.ok).toBe(true);
      if (bound.ok) expect(placesOf(checkBoundFields(bound.value))).toEqual([place]);
    }
  });

  test("a value Postgres can't compare is a 422, not a 500 from the query", () => {
    const places = (entity: "fund" | "firm", where: unknown) => {
      const parsed = parseBoundFilter({ entity, where });
      const bound = parsed.ok ? placesOf(checkBoundFields(parsed.value)) : placesOf(parsed);
      // The same tree as a model's draft, where its values are ones a draft can hold.
      const draft = placesOf(
        checkDraftFields({
          entity,
          where: where as FilterDraft["where"],
          mentions: [],
          unapplied: [],
        }),
      );
      return { bound, draft };
    };
    const vintage = (op: string, value: number) =>
      places("fund", { field: "vintage_year", op, value });
    const funds = (value: number) =>
      places("firm", {
        relation: "managed_funds",
        quantifier: "count",
        count: { op: "gt", value },
      });
    const asOf = (value: unknown) =>
      places("fund", { field: "net_irr_as_of", op: "before", value });
    const both = (place: string) => ({ bound: [place], draft: [place] });

    // A year column is a smallint: 40000 and 2015.5 would fail in Postgres.
    expect(vintage("gt", 40000)).toEqual(both("value where.value"));
    expect(vintage("gt", -40000)).toEqual(both("value where.value"));
    expect(vintage("eq", 2015.5)).toEqual(both("value where.value"));
    expect(vintage("gte", 2015)).toEqual({ bound: [], draft: [] });
    // A count compares with a bigint.
    expect(funds(1e20)).toEqual(both("value where.count.value"));
    expect(funds(1_000_000)).toEqual({ bound: [], draft: [] });
    // Postgres has no year 0. A draft writes dates as periods, so only a bound filter has one.
    expect(asOf({ date: "0000-01-01" }).bound).toEqual(["value where.value.date"]);
    expect(asOf({ date: "1000-01-01" }).bound).toEqual([]);
    expect(
      places("fund", {
        field: "net_irr_as_of",
        op: "during",
        value: { range: { from: "0999-12-31", to: "2026-01-01" } },
      }).bound,
    ).toEqual(["value where.value.range.from"]);
  });
});
