import { describe, expect, test } from "bun:test";
import type { Entity, FilterDraft } from "@app/shared";
import { BRIEF_SENTENCES } from "../src/model/recordings.ts";
import { bindDraft, namesToFind } from "../src/search/bind.ts";
import type { CheckedDraft } from "../src/search/interpret.ts";
import { periodDates } from "../src/search/periods.ts";

const REFERENCE_DATE = "2026-11-01";

function brief(start: string): CheckedDraft {
  const recording = BRIEF_SENTENCES.find(({ sentence }) => sentence.startsWith(start));
  if (!recording) throw new Error(`No brief sentence starts "${start}"`);
  const { unapplied: _none, ...draft } = recording.draft;
  return draft as CheckedDraft;
}

/** Stands in for the resolver: every name is found, with an id made from its mention's. */
const found = (mentionId: string, type: Entity) => ({ id: `${mentionId}-id`, type, name: "Found" });

describe("periods", () => {
  test("a month with no year is the latest one by the reference date, and says so", () => {
    expect(periodDates({ month: 3 }, REFERENCE_DATE)).toEqual({
      from: "2026-03-01",
      to: "2026-04-01",
      label: "March 2026",
      assumption: "March is March 2026, the latest one by 1 Nov 2026.",
    });
    expect(periodDates({ month: 12 }, REFERENCE_DATE)).toMatchObject({
      from: "2025-12-01",
      to: "2026-01-01",
    });
    expect(periodDates({ quarter: 4 }, REFERENCE_DATE)).toMatchObject({
      from: "2026-10-01",
      to: "2027-01-01",
    });
  });

  test("a period with its year needs no assumption", () => {
    expect(periodDates({ year: 2022 }, REFERENCE_DATE)).toEqual({
      from: "2022-01-01",
      to: "2023-01-01",
      label: "2022",
    });
    expect(periodDates({ year: 2024, quarter: 1 }, REFERENCE_DATE)).toMatchObject({
      from: "2024-01-01",
      to: "2024-04-01",
    });
  });

  test("relative periods count from the reference date", () => {
    expect(periodDates({ relative: "last_month" }, REFERENCE_DATE)).toEqual({
      from: "2026-10-01",
      to: "2026-11-01",
      label: "October 2026",
      assumption: "Last month is October 2026, counting from 1 Nov 2026.",
    });
    expect(periodDates({ relative: "last_quarter" }, REFERENCE_DATE)).toMatchObject({
      from: "2026-07-01",
      to: "2026-10-01",
    });
    expect(periodDates({ relative: "last_year" }, "2026-01-15")).toMatchObject({
      from: "2025-01-01",
      to: "2026-01-01",
    });
  });
});

describe("binding a checked draft", () => {
  test("names become records and periods exact dates, with the readings stated", () => {
    expect(bindDraft(brief("Assets we hold"), found, REFERENCE_DATE)).toEqual({
      filter: {
        entity: "asset",
        where: {
          and: [
            { field: "is_held", op: "eq", value: true },
            {
              relation: "holdings",
              quantifier: "exists",
              where: {
                and: [
                  {
                    field: "vehicle",
                    op: "eq",
                    value: { record: { id: "m1-id", type: "vehicle", name: "Found" } },
                  },
                  {
                    not: { field: "latest_mark_date", op: "after", value: { date: "2026-03-31" } },
                  },
                ],
              },
            },
          ],
        },
      },
      assumptions: [
        "March is March 2026, the latest one by 1 Nov 2026.",
        `A negated "since" means nothing after the period's last day, 31 Mar 2026.`,
        "A negated condition also matches records where the value is unknown.",
      ],
    });
  });

  test("during is a half-open range", () => {
    const { filter, assumptions } = bindDraft(brief("Software"), found, REFERENCE_DATE);
    expect(filter.where).toMatchObject({
      and: [{}, {}, { op: "during", value: { range: { from: "2022-01-01", to: "2023-01-01" } } }],
    });
    expect(assumptions).toEqual([]);
  });

  test("states the readings chosen in design.md §9", () => {
    const readings = (start: string) => bindDraft(brief(start), found, REFERENCE_DATE).assumptions;
    expect(readings("Credit funds")).toEqual([
      "A fund's geography is its stated mandate, so a global fund doesn't count as any one region.",
    ]);
    expect(readings("Real estate")).toEqual([
      "Real estate means the real estate strategy, real-estate loans included, not only properties.",
    ]);
    expect(readings("Firms")).toEqual(["A firm's managed funds include its closed funds."]);
    expect(readings("Funds from Kestrel")).toEqual([]);
  });

  test("looks a name up only as the type its condition needs", () => {
    const draft: FilterDraft = {
      entity: "asset",
      where: {
        relation: "holdings",
        quantifier: "exists",
        where: { field: "vehicle", op: "eq", value: { ref: "m1" } },
      },
      mentions: [{ id: "m1", text: "Alder Quarry", types: ["fund", "vehicle"] }],
      unapplied: [],
    };
    expect(namesToFind(draft as CheckedDraft)).toEqual([
      { mention: { id: "m1", text: "Alder Quarry", types: ["fund", "vehicle"] }, type: "vehicle" },
    ]);
  });
});
