import { describe, expect, test } from "bun:test";
import type { FieldInfo } from "@app/shared";
import {
  chipText,
  conditionSummary,
  describeWhere,
  inSentence,
  opLabel,
  type Scope,
} from "./filterText.ts";

const STRATEGY: FieldInfo = {
  name: "strategy",
  label: "Strategy",
  type: "enum",
  ops: ["eq", "in"],
  values: [
    { value: "buyout", label: "Buyout" },
    { value: "real_estate", label: "Real estate" },
  ],
  sortable: true,
};
const NET_IRR: FieldInfo = {
  name: "net_irr",
  label: "Net IRR",
  type: "percent",
  ops: ["gte"],
  sortable: true,
};
const MARK: FieldInfo = {
  name: "latest_mark_date",
  label: "Latest mark",
  type: "date",
  ops: ["on_or_before"],
  sortable: true,
};
const COST: FieldInfo = {
  name: "cost",
  label: "Cost",
  type: "money",
  ops: ["gte"],
  sortable: true,
};
const VEHICLE: FieldInfo = {
  name: "vehicle",
  label: "Vehicle",
  type: "reference",
  ops: ["eq"],
  sortable: false,
};

const ASSET: Scope = {
  fields: [STRATEGY],
  relations: [{ name: "holdings", label: "Holdings", fields: [VEHICLE, MARK], relations: [] }],
};
const FIRM: Scope = {
  fields: [],
  relations: [{ name: "managed_funds", label: "Managed funds", fields: [STRATEGY], relations: [] }],
};
const ALDER_HOLDINGS = {
  record: { id: "v1", type: "vehicle" as const, name: "Alder Holdings LLC" },
};

describe("describeWhere", () => {
  test("reads a relation with its conditions on the same related record", () => {
    const text = describeWhere(
      {
        relation: "holdings",
        quantifier: "exists",
        where: {
          and: [
            { field: "vehicle", op: "eq", value: ALDER_HOLDINGS },
            { field: "latest_mark_date", op: "on_or_before", value: { date: "2026-03-31" } },
          ],
        },
      },
      ASSET,
    );
    expect(text).toBe(
      "Has holdings where vehicle is Alder Holdings LLC and latest mark is on or before 31 Mar 2026",
    );
  });

  test("reads a counted relation", () => {
    const text = describeWhere(
      {
        relation: "managed_funds",
        quantifier: "count",
        count: { op: "gt", value: 1 },
        where: { field: "strategy", op: "eq", value: "buyout" },
      },
      FIRM,
    );
    expect(text).toBe("Has more than 1 managed funds where strategy is Buyout");
  });

  test("puts parentheses around groups inside or and not", () => {
    const text = describeWhere(
      {
        or: [
          { field: "strategy", op: "eq", value: "real_estate" },
          { not: { relation: "holdings", quantifier: "exists" } },
        ],
      },
      ASSET,
    );
    expect(text).toBe("Strategy is Real estate or not (has holdings)");
  });

  test("falls back to the raw names when the catalog doesn't know them", () => {
    expect(describeWhere({ field: "hq_city", op: "eq", value: "Denver" }, ASSET)).toBe(
      "Hq city is Denver",
    );
  });
});

describe("conditionSummary", () => {
  test("shows only the values of a plain match", () => {
    expect(
      conditionSummary({ field: "strategy", op: "in", value: ["buyout", "real_estate"] }, STRATEGY),
    ).toBe("Buyout, Real estate");
    expect(conditionSummary({ field: "vehicle", op: "eq", value: ALDER_HOLDINGS }, VEHICLE)).toBe(
      "Alder Holdings LLC",
    );
  });

  test("shows numbers with a symbol and their unit", () => {
    expect(conditionSummary({ field: "net_irr", op: "gte", value: 15 }, NET_IRR)).toBe("≥ 15%");
  });

  test("shows a money comparison's decimal string with grouped digits", () => {
    expect(conditionSummary({ field: "cost", op: "gte", value: "500000000" }, COST)).toBe(
      "≥ 500,000,000",
    );
  });

  test("shows a during range with inclusive days, and empty checks in words", () => {
    const range = { range: { from: "2022-01-01", to: "2023-01-01" } };
    expect(conditionSummary({ field: "latest_mark_date", op: "during", value: range }, MARK)).toBe(
      "is 1 Jan 2022 – 31 Dec 2022",
    );
    expect(conditionSummary({ field: "latest_mark_date", op: "is_null" }, MARK)).toBe("is empty");
  });
});

describe("chipText", () => {
  test("labels a simple condition, and writes anything else as a sentence", () => {
    expect(chipText({ field: "strategy", op: "eq", value: "buyout" }, ASSET)).toEqual({
      label: "Strategy",
      text: "Buyout",
    });
    expect(chipText({ relation: "holdings", quantifier: "not_exists" }, ASSET)).toEqual({
      text: "Has no holdings",
    });
  });
});

describe("labels", () => {
  test("operators are symbols for numbers and words otherwise", () => {
    expect(opLabel("gte", "percent")).toBe("≥");
    expect(opLabel("eq", "enum")).toBe("is");
    expect(opLabel("on_or_after", "date")).toBe("is on or after");
  });

  test("labels go lowercase inside a sentence, except acronyms", () => {
    expect(inSentence("Net IRR")).toBe("net IRR");
    expect(inSentence("HQ city")).toBe("HQ city");
  });
});
