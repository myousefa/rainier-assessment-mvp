import { describe, expect, test } from "bun:test";
import type { BoundFilter, Page } from "@app/shared";
import { type RecordsState, rowsReadingOf } from "./useRecords.ts";

const page: Page = { entity: "fund", columns: [], rows: [], nextCursor: null };
const searched: BoundFilter = {
  entity: "fund",
  where: { field: "strategy", op: "eq", value: "buyout" },
};
const edited: BoundFilter = {
  entity: "fund",
  where: { field: "strategy", op: "eq", value: "credit" },
};
const settled = { loading: false, error: null, loadingMore: false, moreError: null };

describe("the reading of edited filter rows", () => {
  test("is the edited run's own reading once it answers", () => {
    const state: RecordsState = {
      ...settled,
      page,
      filter: edited,
      interpretation: "Credit funds",
    };
    expect(rowsReadingOf(state, edited)).toEqual({ state: "read", text: "Credit funds" });
  });

  test("is pending, never an older reading, until the edited run answers", () => {
    // Right after a search: the page came with the answer, which has its own reading.
    const fromSearch: RecordsState = { ...settled, page, filter: searched, interpretation: null };
    expect(rowsReadingOf(fromSearch, edited)).toEqual({ state: "running" });
    // An earlier edit's reading, before the next run starts and while it loads.
    const earlier: RecordsState = { ...settled, page, filter: searched, interpretation: "Buyouts" };
    expect(rowsReadingOf(earlier, edited)).toEqual({ state: "running" });
    expect(rowsReadingOf({ ...earlier, loading: true }, edited)).toEqual({ state: "running" });
  });

  test("is the error when the edited run fails", () => {
    const failed: RecordsState = {
      ...settled,
      page: null,
      filter: null,
      interpretation: null,
      error: "That filter took too long to run.",
    };
    expect(rowsReadingOf(failed, edited)).toEqual({
      state: "failed",
      error: "That filter took too long to run.",
    });
  });
});
