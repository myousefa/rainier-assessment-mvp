// Filter conditions in plain English, for the chips, the read-only rows, and the operator choices.
// Field and relation labels come from the catalog.
import type {
  BoundValue,
  ComparisonOp,
  Condition,
  DateRange,
  FieldInfo,
  FieldType,
  Op,
  RelationCondition,
  RelationInfo,
  Where,
} from "@app/shared";
import { addDays, isRange } from "./filterRows.ts";
import { formatDate, groupDigits, humanize } from "./format.ts";

/** What names in a condition refer to: an entity's, or a related record's, fields and relations. */
export type Scope = { fields: FieldInfo[]; relations: RelationInfo[] };

const NO_SCOPE: Scope = { fields: [], relations: [] };
const NUMERIC: ReadonlySet<FieldType> = new Set(["number", "percent", "money"]);
const SYMBOLS: Record<ComparisonOp, string> = { eq: "=", gt: ">", gte: "≥", lt: "<", lte: "≤" };
const COUNT_WORDS: Record<ComparisonOp, string> = {
  eq: "exactly",
  gt: "more than",
  gte: "at least",
  lt: "fewer than",
  lte: "at most",
};
const OP_WORDS: Record<Op, string> = {
  eq: "is",
  in: "is any of",
  gt: "is more than",
  gte: "is at least",
  lt: "is less than",
  lte: "is at most",
  is_null: "is empty",
  is_not_null: "is not empty",
  before: "is before",
  after: "is after",
  on_or_before: "is on or before",
  on_or_after: "is on or after",
  during: "is during",
};

/** The operator as the row editor shows it: a symbol for numbers ("≥"), words otherwise. */
export function opLabel(op: Op, type: FieldType): string {
  return NUMERIC.has(type) && isComparison(op) ? SYMBOLS[op] : OP_WORDS[op];
}

/**
 * A condition without its field label, for a chip: "Buyout, Growth", "≥ 15%", "is empty",
 * "is before 1 Jun 2026". A plain match shows only its values: "Strategy: Buyout".
 */
export function conditionSummary(condition: Condition<BoundValue>, field?: FieldInfo): string {
  const { op, value } = condition;
  const plainMatch = (op === "eq" || op === "in") && !NUMERIC.has(field?.type ?? "text");
  return plainMatch && value !== undefined ? valueText(value, field) : opAndValue(condition, field);
}

/**
 * A top-level condition as a chip: a field label and its summary ("Strategy", "Buyout"), or, for
 * anything that isn't one simple condition, the whole thing as a sentence with no label.
 */
export function chipText(where: Where<BoundValue>, scope: Scope): { label?: string; text: string } {
  if (!("field" in where)) return { text: describeWhere(where, scope) };
  const field = scope.fields.find((candidate) => candidate.name === where.field);
  return { label: field?.label ?? humanize(where.field), text: conditionSummary(where, field) };
}

/** A condition tree as a sentence: "Has holdings where vehicle is Alder Holdings LLC". */
export function describeWhere(where: Where<BoundValue>, scope: Scope): string {
  const text = phrase(where, scope, false);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A field or relation label inside a sentence: "Net IRR" → "net IRR"; "HQ city" stays. */
export function inSentence(label: string): string {
  return /^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
}

/** `nested` puts parentheses around an and/or, so it can't be misread inside a larger sentence. */
function phrase(where: Where<BoundValue>, scope: Scope, nested: boolean): string {
  const group = (parts: Where<BoundValue>[], joiner: string) => {
    const text = parts.map((part) => phrase(part, scope, true)).join(joiner);
    return nested ? `(${text})` : text;
  };
  if ("and" in where) return group(where.and, " and ");
  if ("or" in where) return group(where.or, " or ");
  if ("not" in where) return `not (${phrase(where.not, scope, false)})`;
  if ("relation" in where) return relationPhrase(where, scope, nested);
  const field = scope.fields.find((candidate) => candidate.name === where.field);
  return `${inSentence(field?.label ?? humanize(where.field))} ${opAndValue(where, field)}`;
}

function relationPhrase(
  condition: RelationCondition<BoundValue>,
  scope: Scope,
  nested: boolean,
): string {
  const relation = scope.relations.find((candidate) => candidate.name === condition.relation);
  const label = inSentence(relation?.label ?? humanize(condition.relation));
  const inner = condition.where
    ? ` where ${phrase(condition.where, relation ?? NO_SCOPE, nested)}`
    : "";
  switch (condition.quantifier) {
    case "exists":
      return `has ${label}${inner}`;
    case "not_exists":
      return `has no ${label}${inner}`;
    case "count":
      return `has ${COUNT_WORDS[condition.count.op]} ${condition.count.value} ${label}${inner}`;
  }
}

function opAndValue({ op, value }: Condition<BoundValue>, field?: FieldInfo): string {
  const label = opLabel(op, field?.type ?? "text");
  if (value === undefined) return label;
  if (op === "during" && isRange(value)) return rangeText(value.range);
  return `${label} ${valueText(value, field)}`;
}

/** A value as text: "Kestrel Partners", "15%", "30 Sep 2026", "Buyout, Growth". */
function valueText(value: BoundValue, field?: FieldInfo): string {
  if (Array.isArray(value)) return value.map((item) => valueText(item, field)).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return field?.type === "percent" ? `${value}%` : String(value);
  if (typeof value === "string") {
    // A money comparison is a decimal string (docs/api.md, "Condition values").
    if (field?.type === "money") return groupDigits(value);
    if (field?.type !== "enum") return value;
    return field.values?.find((option) => option.value === value)?.label ?? humanize(value);
  }
  if ("record" in value) return value.record.name;
  if ("date" in value) return formatDate(value.date);
  return rangeText(value.range);
}

/** A half-open range (from ≤ d < to) with inclusive days: "is 1 Jan 2022 – 31 Dec 2022". */
function rangeText({ from, to }: DateRange): string {
  if (from && to) return `is ${formatDate(from)} – ${formatDate(addDays(to, -1))}`;
  if (from) return `is on or after ${formatDate(from)}`;
  return to ? `is before ${formatDate(to)}` : "is any date";
}

function isComparison(op: Op): op is ComparisonOp {
  return op in SYMBOLS;
}
