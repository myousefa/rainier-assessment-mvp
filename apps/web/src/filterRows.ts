// Filter rows: the page's editable form of a bound filter's `where`. The top level of `where` is
// read as rows joined by "and". A row is editable when it is one simple condition on the entity's
// own fields. Anything else (a relation, an or, a not, a record reference) becomes a read-only row
// that is sent back exactly as the API returned it.
import {
  type BoundValue,
  type Condition,
  type DateRange,
  type FieldInfo,
  type FieldType,
  isDecimalAmount,
  type Op,
  type Where,
} from "@app/shared";

export type EditableRow = {
  kind: "editable";
  key: string;
  field: string;
  op: Op;
  /** Picked enum values: one for `eq`, any number for `in`. */
  values: string[];
  /**
   * The typed value: a number, a decimal amount, an ISO date, "true" or "false", or text (for
   * `in`, values separated by commas). For `during`, the first day.
   */
  text: string;
  /** For `during`: the last day, inclusive. */
  until: string;
  /** Filled in by AI search and not edited since. */
  fromSearch: boolean;
};

export type ReadOnlyRow = {
  kind: "read-only";
  key: string;
  where: Where<BoundValue>;
  fromSearch: boolean;
};

export type FilterRow = EditableRow | ReadOnlyRow;

/** Record references need a record picker, which the MVP doesn't have, so they stay read-only. */
const EDITABLE_TYPES: ReadonlySet<FieldType> = new Set([
  "enum",
  "number",
  "percent",
  "money",
  "date",
  "boolean",
  "text",
]);
const NO_VALUE: ReadonlySet<Op> = new Set(["is_null", "is_not_null"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The operator a new row starts with, when the field allows it. */
const PREFERRED_OP: Partial<Record<FieldType, Op>> = {
  enum: "in",
  number: "gte",
  percent: "gte",
  money: "gte",
  date: "on_or_after",
  boolean: "eq",
  text: "eq",
};

let lastKey = 0;
const newKey = () => `row-${++lastKey}`;

/** The fields a user can filter on by hand. */
export function editableFields(fields: FieldInfo[]): FieldInfo[] {
  return fields.filter((field) => EDITABLE_TYPES.has(field.type) && field.ops.length > 0);
}

export function newRow(field: FieldInfo, key = newKey()): EditableRow {
  const op = startingOp(field);
  const text = field.type === "boolean" ? "true" : "";
  return {
    kind: "editable",
    key,
    field: field.name,
    op,
    values: [],
    text,
    until: "",
    fromSearch: false,
  };
}

/**
 * The type's usual operator when the field allows it. A field with only the empty checks (money in
 * mixed currencies) starts on "is not empty", which keeps the rows that have a value.
 */
function startingOp({ type, ops }: FieldInfo): Op {
  const preferred = PREFERRED_OP[type];
  if (preferred && ops.includes(preferred)) return preferred;
  if (ops.includes("is_not_null") && ops.every((op) => NO_VALUE.has(op))) return "is_not_null";
  return ops[0] ?? "eq";
}

/** The row with another operator, keeping the inputs that still fit it. */
export function withOp(row: EditableRow, op: Op): EditableRow {
  const values = op === "eq" ? row.values.slice(0, 1) : row.values;
  return { ...row, op, values, fromSearch: false };
}

/** The rows for a filter's `where`, as AI search returned it. */
export function rowsFromWhere(
  where: Where<BoundValue> | undefined,
  fields: FieldInfo[],
): FilterRow[] {
  if (!where) return [];
  const parts = "and" in where ? where.and : [where];
  return parts.map(
    (part) =>
      editableRow(part, fields) ?? {
        kind: "read-only",
        key: newKey(),
        where: part,
        fromSearch: true,
      },
  );
}

/** The rows as a `where`: complete rows only, joined by "and". Undefined when none are complete. */
export function whereFromRows(
  rows: FilterRow[],
  fields: FieldInfo[],
): Where<BoundValue> | undefined {
  const parts = rows.flatMap((row) => rowWhere(row, fields) ?? []);
  return parts.length > 1 ? { and: parts } : parts[0];
}

/** One row as a condition, or null while it is incomplete. */
export function rowWhere(row: FilterRow, fields: FieldInfo[]): Where<BoundValue> | null {
  if (row.kind === "read-only") return row.where;
  const field = fields.find((candidate) => candidate.name === row.field);
  return field ? conditionFromRow(row, field) : null;
}

/** "2022-12-31" plus one day is "2023-01-01". Plain calendar dates, so the time zone is UTC. */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function editableRow(part: Where<BoundValue>, fields: FieldInfo[]): EditableRow | null {
  if (!("field" in part)) return null;
  const field = editableFields(fields).find((candidate) => candidate.name === part.field);
  if (!field?.ops.includes(part.op)) return null;
  const inputs = inputsFor(part, field);
  return inputs && { ...newRow(field), op: part.op, ...inputs, fromSearch: true };
}

/** A condition's value as row inputs, or null when the row editor can't show it. */
function inputsFor(
  { op, value }: Condition<BoundValue>,
  field: FieldInfo,
): Partial<EditableRow> | null {
  if (NO_VALUE.has(op)) return value === undefined ? {} : null;
  switch (field.type) {
    case "enum":
      if (op === "eq" && typeof value === "string") return { values: [value] };
      if (op === "in" && Array.isArray(value) && value.every((item) => typeof item === "string")) {
        return { values: value };
      }
      return null;
    case "number":
    case "percent":
      return typeof value === "number" ? { text: String(value) } : null;
    case "money":
      return typeof value === "string" && isDecimalAmount(value) ? { text: value } : null;
    case "boolean":
      return typeof value === "boolean" ? { text: String(value) } : null;
    case "text":
      if (op !== "in") return typeof value === "string" ? { text: value } : null;
      // Typed back as one comma-separated list, so a value holding a comma can't be shown.
      if (!Array.isArray(value)) return null;
      return value.every((item) => typeof item === "string" && !item.includes(","))
        ? { text: value.join(", ") }
        : null;
    case "date":
      if (op === "during") return isRange(value) ? rangeInputs(value.range) : null;
      return isDate(value) ? { text: value.date } : null;
    default:
      return null;
  }
}

function conditionFromRow(row: EditableRow, field: FieldInfo): Condition<BoundValue> | null {
  const { op } = row;
  const condition = (value: BoundValue): Condition<BoundValue> => ({ field: row.field, op, value });
  if (NO_VALUE.has(op)) return { field: row.field, op };
  switch (field.type) {
    case "enum": {
      const [first] = row.values;
      if (first === undefined) return null;
      return condition(op === "in" ? row.values : first);
    }
    case "number":
    case "percent": {
      const number = row.text.trim() === "" ? Number.NaN : Number(row.text);
      return Number.isFinite(number) ? condition(number) : null;
    }
    case "money": {
      const amount = row.text.trim();
      return isDecimalAmount(amount) ? condition(amount) : null;
    }
    case "boolean":
      return condition(row.text === "true");
    case "text": {
      if (op !== "in") return row.text.trim() ? condition(row.text.trim()) : null;
      const values = row.text.split(",").flatMap((item) => item.trim() || []);
      return values.length > 0 ? condition(values) : null;
    }
    case "date": {
      if (op !== "during") return ISO_DATE.test(row.text) ? condition({ date: row.text }) : null;
      const range = rangeFromInputs(row.text, row.until);
      return range ? condition({ range }) : null;
    }
    default:
      return null;
  }
}

/** A half-open range (from ≤ d < to) as the inclusive first and last days the user sees. */
function rangeInputs({ from, to }: DateRange): Partial<EditableRow> {
  return { text: from ?? "", until: to ? addDays(to, -1) : "" };
}

function rangeFromInputs(first: string, last: string): DateRange | null {
  const from = ISO_DATE.test(first) ? first : undefined;
  const to = ISO_DATE.test(last) ? addDays(last, 1) : undefined;
  if (!from && !to) return null;
  return { ...(from && { from }), ...(to && { to }) };
}

function isDate(value: BoundValue | undefined): value is { date: string } {
  return typeof value === "object" && value !== null && "date" in value;
}

export function isRange(value: BoundValue | undefined): value is { range: DateRange } {
  return typeof value === "object" && value !== null && "range" in value;
}
