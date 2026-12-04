import { describe, expect, test } from "bun:test";
import { isDecimalAmount } from "@app/shared";

describe("a decimal amount", () => {
  test("is digits with an optional point, up to 15 digits before it and 2 after", () => {
    for (const text of ["0", "500000000", "12.5", "12.50", "999999999999999.99"]) {
      expect(isDecimalAmount(text)).toBe(true);
    }
  });

  test("is never longer, signed, grouped, or in another notation", () => {
    const tooLong = "9".repeat(131_073);
    for (const text of [
      "1000000000000000",
      "12.505",
      tooLong,
      "",
      "-5",
      "1,250,000",
      "1e9",
      ".5",
      "5.",
      " 5",
    ]) {
      expect(isDecimalAmount(text)).toBe(false);
    }
  });
});
