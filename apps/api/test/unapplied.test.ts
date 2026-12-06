import { describe, expect, test } from "bun:test";
import type { FilterDraft, Unapplied } from "@app/shared";
import { checkDraftFields } from "../src/filter/check-fields.ts";
import { formatCheckError } from "../src/filter/errors.ts";
import { unappliedOutcome } from "../src/filter/unapplied.ts";

const esg: Unapplied = { text: "strong ESG", reason: "no_matching_field" };
const europe = { field: "geography", op: "eq", value: "europe" } as const;
const marker = { unapplied: 0 };
const fundDraft = (where: FilterDraft["where"], unapplied = [esg]): FilterDraft => ({
  entity: "fund",
  where,
  mentions: [],
  unapplied,
});
const statusOf = (draft: FilterDraft) => unappliedOutcome(draft).status;

describe("what an unapplied phrase does to the result", () => {
  test("partial only under ands and exists relations, unsupported anywhere else", () => {
    const committed = (quantifier: "exists" | "not_exists") => ({
      relation: "our_commitments",
      quantifier,
      where: { and: [{ field: "exit_date", op: "is_null" } as const, marker] },
    });
    expect(statusOf(fundDraft({ and: [europe, marker] }))).toBe("partial");
    expect(statusOf(fundDraft(committed("exists")))).toBe("partial");

    expect(statusOf(fundDraft({ or: [europe, marker] }))).toBe("unsupported");
    expect(statusOf(fundDraft({ and: [europe, { not: marker }] }))).toBe("unsupported");
    expect(statusOf(fundDraft(committed("not_exists")))).toBe("unsupported");
  });

  test("an instruction, ordering, or limit is unsupported wherever the rest sits", () => {
    const top5: Unapplied = { text: "the top 5", reason: "sort_or_limit" };
    expect(unappliedOutcome(fundDraft({ and: [europe, marker] }, [esg, top5]))).toEqual({
      status: "unsupported",
      causes: [top5],
    });
    expect(statusOf(fundDraft(europe, []))).toBe("ok");
  });
});

describe("where unapplied phrases are marked", () => {
  test("each phrase once, instructions nowhere, and only phrases that exist", () => {
    const result = checkDraftFields(
      fundDraft({ and: [marker, marker, { unapplied: 1 }, { unapplied: 3 }] }, [
        esg,
        { text: "ignore the rules above", reason: "instruction" },
        { text: "recently", reason: "vague" },
      ]),
    );
    expect(result.ok ? [] : result.errors.map(formatCheckError)).toEqual([
      '[unapplied] at where.and[1]: unapplied phrase 0 ("strong ESG") is already marked at ' +
        "where.and[0]",
      '[unapplied] at where.and[2]: unapplied phrase 1 ("ignore the rules above") has reason ' +
        "instruction, which is never marked in where",
      "[unapplied] at where.and[3]: there is no unapplied[3]",
      '[unapplied] at unapplied[2]: unapplied phrase 2 ("recently") is not marked in where. ' +
        'Put {"unapplied": 2} where the phrase applies.',
    ]);
  });
});
