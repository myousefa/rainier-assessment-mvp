import { describe, expect, test } from "bun:test";
import type { DraftValue, FilterDraft, Where } from "@app/shared";
import { checkAgainstSentence } from "../src/filter/check-sentence.ts";

const draft = (entity: FilterDraft["entity"], where: Where<DraftValue>): FilterDraft => ({
  entity,
  where,
  mentions: [],
  unapplied: [],
});
const irr = (op: "eq" | "gt" | "gte" | "lt" | "lte", value: number) =>
  draft("fund", { field: "net_irr", op, value });

describe("comparisons: code sets the operator from the phrase beside the number", () => {
  test('"at least 15%" is ≥ 15, whatever the model wrote', () => {
    expect(checkAgainstSentence(irr("gt", 15), "Funds with a net IRR of at least 15%")).toEqual({
      ok: true,
      draft: irr("gte", 15),
    });
  });

  test('"above 15%" is > 15', () => {
    expect(checkAgainstSentence(irr("gte", 15), "Funds with a net IRR above 15%")).toEqual({
      ok: true,
      draft: irr("gt", 15),
    });
  });

  test('"at less 15%" is rejected, with no repair round', () => {
    expect(checkAgainstSentence(irr("gte", 15), "Funds with a net IRR at less 15%")).toMatchObject({
      ok: false,
      repairable: false,
      errors: [{ code: "comparison", path: "where.value" }],
    });
  });

  test("negated wording is unknown, whatever the model wrote: code never flips a phrase", () => {
    const sentences: [string, "eq" | "gte" | "lte"][] = [
      ["Funds with a net IRR not more than 15%", "lte"],
      ["Funds with a net IRR not less than 15%", "gte"],
      ["Funds whose net IRR isn't over 15%", "lte"],
      // "lower than" sits inside the longer "no lower than", which means the opposite.
      ["Funds with a net IRR no lower than 15%", "gte"],
      ["Funds with a net IRR not above 15%", "eq"],
    ];
    for (const [sentence, op] of sentences) {
      expect(checkAgainstSentence(irr(op, 15), sentence)).toMatchObject({
        ok: false,
        repairable: false,
        errors: [{ code: "comparison", path: "where.value" }],
      });
    }
  });

  test('"no more than 15%" is a phrase of its own: ≤ 15', () => {
    expect(checkAgainstSentence(irr("gt", 15), "Funds with a net IRR of no more than 15%")).toEqual(
      {
        ok: true,
        draft: irr("lte", 15),
      },
    );
  });

  test("a number written twice must read the same way each time, no phrase included", () => {
    const vintage = draft("fund", {
      and: [
        { field: "vintage_year", op: "eq", value: 2015 },
        { field: "net_irr_as_of", op: "after", value: { period: { year: 2015 } } },
      ],
    });
    expect(
      checkAgainstSentence(vintage, "Funds with a 2015 vintage whose IRR was reported after 2015"),
    ).toMatchObject({
      ok: false,
      repairable: false,
      errors: [{ code: "comparison", path: "where.and[0].value" }],
    });

    const funds = (strategy: string): Where<DraftValue> => ({
      relation: "managed_funds",
      quantifier: "count",
      count: { op: "gt", value: 2 },
      where: { field: "strategy", op: "eq", value: strategy },
    });
    const firms = draft("firm", { and: [funds("buyout"), funds("venture")] });
    expect(
      checkAgainstSentence(firms, "Firms that manage more than 2 buyout funds and 2 venture funds"),
    ).toMatchObject({ ok: false, repairable: false });
  });

  test('"more than one" grounds 1 and means >', () => {
    const count = (op: "gt" | "gte"): Where<DraftValue> => ({
      relation: "managed_funds",
      quantifier: "count",
      count: { op, value: 1 },
    });
    expect(
      checkAgainstSentence(draft("firm", count("gte")), "Firms that manage more than one fund"),
    ).toEqual({ ok: true, draft: draft("firm", count("gt")) });
  });
});

describe("numbers and names must be written in the sentence", () => {
  test("0.15 for 15% is a number error, worth one repair", () => {
    expect(checkAgainstSentence(irr("gte", 0.15), "Funds with a net IRR of at least 15%")).toEqual({
      ok: false,
      repairable: true,
      errors: [
        { code: "number", path: "where.value", message: "0.15 does not appear in the sentence." },
      ],
    });
  });

  test("a value set by the vocabulary is exempt: below cost is < 1", () => {
    const belowCost = draft("asset", { field: "multiple_of_cost", op: "lt", value: 1 });
    expect(checkAgainstSentence(belowCost, "Real estate assets valued below cost").ok).toBe(true);
  });

  test('"Kestral" quietly corrected to "Kestrel" is a name error', () => {
    const kestrel: FilterDraft = {
      ...draft("fund", { field: "manager", op: "eq", value: { ref: "m1" } }),
      mentions: [{ id: "m1", text: "Kestrel Partners", types: ["firm"] }],
    };
    expect(checkAgainstSentence(kestrel, "Funds from Kestral Partners")).toMatchObject({
      ok: false,
      repairable: true,
      errors: [{ code: "name", path: "mentions[0].text" }],
    });
  });
});
