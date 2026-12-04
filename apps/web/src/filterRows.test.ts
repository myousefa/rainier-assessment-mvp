import { describe, expect, test } from "bun:test";
import type { BoundValue, FieldInfo, Where } from "@app/shared";
import {
  addDays,
  type EditableRow,
  editableFields,
  newRow,
  rowsFromWhere,
  whereFromRows,
  withOp,
} from "./filterRows.ts";

const field = (name: string, type: FieldInfo["type"], ops: FieldInfo["ops"]): FieldInfo => ({
  name,
  label: name,
  type,
  ops,
  sortable: true,
});

const FIELDS: FieldInfo[] = [
  field("strategy", "enum", ["eq", "in", "is_null", "is_not_null"]),
  field("net_irr", "percent", ["gt", "gte", "lt", "lte", "is_null"]),
  field("formed", "date", ["before", "on_or_after", "during"]),
  field("is_held", "boolean", ["eq"]),
  field("manager", "reference", ["eq", "in"]),
  field("target_size", "money", ["gte"]),
];

const KESTREL = { record: { id: "f1", type: "firm" as const, name: "Kestrel Partners" } };
const HOLDINGS: Where<BoundValue> = { relation: "holdings", quantifier: "exists" };

describe("rowsFromWhere", () => {
  test("makes simple conditions editable and keeps everything else read-only", () => {
    const rows = rowsFromWhere(
      {
        and: [
          { field: "strategy", op: "in", value: ["buyout", "growth"] },
          { field: "net_irr", op: "gte", value: 15 },
          { field: "manager", op: "eq", value: KESTREL },
          HOLDINGS,
        ],
      },
      FIELDS,
    );
    expect(rows.map((row) => row.kind)).toEqual(["editable", "editable", "read-only", "read-only"]);
    expect(rows[0]).toMatchObject({ field: "strategy", op: "in", values: ["buyout", "growth"] });
    expect(rows[1]).toMatchObject({ field: "net_irr", op: "gte", text: "15", fromSearch: true });
  });

  test("reads a bare condition as one row and an or as one read-only row", () => {
    expect(rowsFromWhere({ field: "is_held", op: "eq", value: true }, FIELDS)).toMatchObject([
      { kind: "editable", text: "true" },
    ]);
    const or: Where<BoundValue> = {
      or: [
        { field: "net_irr", op: "gte", value: 15 },
        { field: "is_held", op: "eq", value: true },
      ],
    };
    expect(rowsFromWhere(or, FIELDS)).toMatchObject([{ kind: "read-only", where: or }]);
  });

  test("keeps money conditions read-only: their value has no currency to edit", () => {
    const rows = rowsFromWhere({ field: "target_size", op: "gte", value: 500 }, FIELDS);
    expect(rows).toMatchObject([{ kind: "read-only" }]);
  });

  test("shows a during range with its inclusive last day", () => {
    const rows = rowsFromWhere(
      { field: "formed", op: "during", value: { range: { from: "2022-01-01", to: "2023-01-01" } } },
      FIELDS,
    );
    expect(rows).toMatchObject([{ text: "2022-01-01", until: "2022-12-31" }]);
  });
});

describe("whereFromRows", () => {
  test("gives back the where it was read from", () => {
    const where: Where<BoundValue> = {
      and: [
        { field: "strategy", op: "eq", value: "buyout" },
        { field: "net_irr", op: "is_null" },
        {
          field: "formed",
          op: "during",
          value: { range: { from: "2022-01-01", to: "2023-01-01" } },
        },
        { field: "manager", op: "eq", value: KESTREL },
        HOLDINGS,
      ],
    };
    expect(whereFromRows(rowsFromWhere(where, FIELDS), FIELDS)).toEqual(where);
  });

  test("leaves out incomplete rows, and unwraps a single condition", () => {
    const strategy = editableFields(FIELDS)[0];
    const irr = editableFields(FIELDS)[1];
    if (!strategy || !irr) throw new Error("fixture fields missing");
    const empty = newRow(strategy);
    const typed: EditableRow = { ...newRow(irr), text: "12.5" };
    const halfTyped: EditableRow = { ...newRow(irr), text: "-" };
    expect(whereFromRows([empty, halfTyped], FIELDS)).toBeUndefined();
    expect(whereFromRows([empty, typed], FIELDS)).toEqual({
      field: "net_irr",
      op: "gte",
      value: 12.5,
    });
  });

  test("sends an open-ended during range with only the bound that was typed", () => {
    const formed = editableFields(FIELDS).find((candidate) => candidate.name === "formed");
    if (!formed) throw new Error("fixture field missing");
    const row: EditableRow = { ...newRow(formed), op: "during", until: "2022-12-31" };
    expect(whereFromRows([row], FIELDS)).toEqual({
      field: "formed",
      op: "during",
      value: { range: { to: "2023-01-01" } },
    });
  });
});

describe("rows", () => {
  test("only fields with a value editor and operators can be picked by hand", () => {
    expect(editableFields(FIELDS).map((candidate) => candidate.name)).toEqual([
      "strategy",
      "net_irr",
      "formed",
      "is_held",
    ]);
  });

  test("a new row starts on the type's usual operator when the field allows it", () => {
    const [strategy, irr, formed] = editableFields(FIELDS);
    expect(strategy && newRow(strategy).op).toBe("in");
    expect(irr && newRow(irr).op).toBe("gte");
    expect(formed && newRow(formed).op).toBe("on_or_after");
  });

  test("switching to eq keeps only the first picked value", () => {
    const [strategy] = editableFields(FIELDS);
    if (!strategy) throw new Error("fixture field missing");
    const row: EditableRow = { ...newRow(strategy), values: ["buyout", "growth"] };
    expect(withOp(row, "eq").values).toEqual(["buyout"]);
  });

  test("addDays crosses month, year, and leap-day boundaries", () => {
    expect(addDays("2023-01-01", -1)).toBe("2022-12-31");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
  });
});
