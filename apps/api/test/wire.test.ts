import { describe, expect, test } from "bun:test";
import { checkError } from "../src/filter/errors.ts";
import { atWirePath, fromWire, toWire } from "../src/filter/wire.ts";
import { BRIEF_SENTENCES, WORKED_EXAMPLES } from "../src/model/recordings.ts";

const condition = { field: "status", op: "eq", value: "raising" };
const draft = (where: unknown) => ({ entity: "fund", where, mentions: [], unapplied: [] });

describe("the model's group form", () => {
  test("turns into the recorded drafts and back, for every recording", () => {
    for (const { draft } of [...WORKED_EXAMPLES, ...BRIEF_SENTENCES]) {
      const wire = toWire(draft);
      const back = fromWire(structuredClone(wire));
      expect(back).toEqual({ ok: true, value: draft });
      if (back.ok) expect(toWire(back.value as typeof draft)).toEqual(wire);
    }
  });

  test("converts groups inside relations", () => {
    const wire = draft({
      relation: "holdings",
      quantifier: "exists",
      where: { group: "not", items: [{ group: "or", items: [condition, { unapplied: 0 }] }] },
    });
    expect(fromWire(wire)).toEqual({
      ok: true,
      value: draft({
        relation: "holdings",
        quantifier: "exists",
        where: { not: { or: [condition, { unapplied: 0 }] } },
      }),
    });
  });

  test("needs exactly one item in a not group", () => {
    const wire = draft({
      group: "and",
      items: [
        condition,
        { group: "not", items: [] },
        { group: "not", items: [condition, condition] },
      ],
    });
    expect(fromWire(wire)).toEqual({
      ok: false,
      errors: [
        checkError("shape", "where.items[1].items", "a not group takes one item, not 0"),
        checkError("shape", "where.items[2].items", "a not group takes one item, not 2"),
      ],
    });
  });

  test("leaves anything that isn't a group for the shape checks", () => {
    const odd = draft({ group: "and", items: [condition], extra: true });
    expect(fromWire(odd)).toEqual({ ok: true, value: odd });
    expect(fromWire("not an object")).toEqual({ ok: true, value: "not an object" });
  });
});

describe("check errors at the model's own places", () => {
  test("name items where the draft has and, or, and not", () => {
    const cases: [string, string][] = [
      ["where.and[1].value", "where.items[1].value"],
      ["where.or[0].not.field", "where.items[0].items[0].field"],
      ["where.and[2].where.not.and[0].op", "where.items[2].where.items[0].items[0].op"],
      ["where.not", "where.items[0]"],
      ["where.or", "where.items"],
      ["mentions[0].types", "mentions[0].types"],
    ];
    for (const [draftPath, wirePath] of cases) {
      expect(atWirePath(checkError("value", draftPath, "bad")).path).toBe(wirePath);
    }
  });

  test("rewrite paths quoted in the message, and leave other words alone", () => {
    const error = checkError(
      "unapplied",
      "where.or[1]",
      "phrase 0 is already marked at where.and[0].not; and/or/not is never marked in where",
    );
    expect(atWirePath(error)).toEqual(
      checkError(
        "unapplied",
        "where.items[1]",
        "phrase 0 is already marked at where.items[0].items[0]; and/or/not is never marked in where",
      ),
    );
  });
});
