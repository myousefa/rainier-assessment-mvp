import { describe, expect, test } from "bun:test";
import { EMPTY, formatCell, formatDate, formatMoney, groupDigits, humanize } from "./format.ts";

describe("formatCell", () => {
  test("shows a dash for a missing value of any type", () => {
    expect(formatCell(null, "money")).toBe(EMPTY);
    expect(formatCell(undefined, "text")).toBe(EMPTY);
  });

  test("appends % to a percent, keeping its digits", () => {
    expect(formatCell("18.40", "percent")).toBe("18.40%");
    expect(formatCell(15, "percent")).toBe("15%");
  });

  test("leaves numbers ungrouped, so years read as years", () => {
    expect(formatCell(2021, "number")).toBe("2021");
    expect(formatCell("1.04", "number")).toBe("1.04");
  });

  test("writes booleans as Yes and No", () => {
    expect(formatCell(true, "boolean")).toBe("Yes");
    expect(formatCell(false, "boolean")).toBe("No");
  });

  test("routes money, dates and enums to their formatters", () => {
    expect(formatCell("475000000.00", "money")).toBe("475M");
    expect(formatCell("2026-09-30", "date")).toBe("30 Sep 2026");
    expect(formatCell("real_estate", "enum")).toBe("Real estate");
  });
});

describe("formatMoney", () => {
  test("shows millions to one decimal, without a trailing .0", () => {
    expect(formatMoney("475000000.00")).toBe("475M");
    expect(formatMoney("12345678")).toBe("12.3M");
    expect(formatMoney("1008000000")).toBe("1,008M");
  });

  test("rounds half up exactly at the boundary", () => {
    expect(formatMoney("1049999.99")).toBe("1M");
    expect(formatMoney("1050000.00")).toBe("1.1M");
  });

  test("shows amounts under a million in whole units", () => {
    expect(formatMoney("950000.49")).toBe("950,000");
    expect(formatMoney("950000.50")).toBe("950,001");
    expect(formatMoney("-2500")).toBe("-2,500");
  });

  test("returns anything that isn't a decimal unchanged", () => {
    expect(formatMoney("n/a")).toBe("n/a");
  });
});

describe("groupDigits", () => {
  test("groups the whole part and keeps every decimal", () => {
    expect(groupDigits("475000000.00")).toBe("475,000,000.00");
    expect(groupDigits("-1234.5")).toBe("-1,234.5");
    expect(groupDigits("999")).toBe("999");
  });
});

describe("formatDate", () => {
  test("writes an ISO date as day, month, year", () => {
    expect(formatDate("2019-11-01")).toBe("1 Nov 2019");
  });

  test("returns anything that isn't an ISO date unchanged", () => {
    expect(formatDate("2019-13-01")).toBe("2019-13-01");
    expect(formatDate("soon")).toBe("soon");
  });
});

describe("humanize", () => {
  test("turns an enum code into a sentence-case label", () => {
    expect(humanize("limited_liability_company")).toBe("Limited liability company");
  });
});
