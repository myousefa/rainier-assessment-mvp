// The filter in plain English (design.md §2, step 7), written by code from the registry's
// labels, so it says exactly what ran: "Funds where manager is Kestrel Partners and net IRR
// is at least 15%".

import type {
  BoundFilter,
  BoundValue,
  ComparisonOp,
  Condition,
  Op,
  RelationCondition,
  Where,
} from "@app/shared";
import { dayBefore, formatDate } from "../dates.ts";
import { entities, type FieldDef, lookup, type TargetDef, targets } from "../registry/index.ts";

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
  during: "is",
};

const COUNT_WORDS: Record<ComparisonOp, string> = {
  eq: "exactly",
  gt: "more than",
  gte: "at least",
  lt: "fewer than",
  lte: "at most",
};

export function interpretation(filter: BoundFilter): string {
  const entity = entities[filter.entity];
  const where = filter.where ? ` where ${phrase(filter.where, entity, false)}` : "";
  const sort = filter.sort?.length
    ? `, sorted by ${filter.sort
        .map(({ field, direction }) => {
          const label = lookup(entity.fields, field)?.label ?? field;
          return `${inSentence(label)} (${direction === "asc" ? "ascending" : "descending"})`;
        })
        .join(", then ")}`
    : "";
  return `${entity.pluralLabel}${where}${sort}`;
}

/** `nested` puts an and/or in parentheses, so it can't be misread inside a larger phrase. */
function phrase(where: Where<BoundValue>, target: TargetDef, nested: boolean): string {
  const group = (items: Where<BoundValue>[], joiner: string) => {
    const text = items.map((item) => phrase(item, target, true)).join(joiner);
    return nested ? `(${text})` : text;
  };
  if ("and" in where) return group(where.and, " and ");
  if ("or" in where) return group(where.or, " or ");
  if ("not" in where) return `not (${phrase(where.not, target, false)})`;
  if ("relation" in where) return relationPhrase(where, target);
  return conditionPhrase(where, target);
}

function relationPhrase(node: RelationCondition<BoundValue>, target: TargetDef): string {
  const relation = lookup(target.relations, node.relation);
  const label = inSentence(relation?.label ?? node.relation);
  const inner =
    node.where && relation ? ` where ${phrase(node.where, targets[relation.target], true)}` : "";
  switch (node.quantifier) {
    case "exists":
      return `has ${label}${inner}`;
    case "not_exists":
      return `has no ${label}${inner}`;
    case "count":
      return `has ${COUNT_WORDS[node.count.op]} ${node.count.value} ${label}${inner}`;
  }
}

function conditionPhrase({ field: name, op, value }: Condition<BoundValue>, target: TargetDef) {
  const field = lookup(target.fields, name);
  const label = inSentence(field?.label ?? name);
  if (value === undefined) return `${label} ${OP_WORDS[op]}`;
  return `${label} ${OP_WORDS[op]} ${valueText(value, field)}`;
}

function valueText(value: BoundValue, field: FieldDef | undefined): string {
  if (Array.isArray(value)) return value.map((item) => valueText(item, field)).join(", ");
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return field?.type === "percent" ? `${value}%` : `${value}`;
  if (typeof value === "string") {
    if (field?.type === "money" && typeof field.currency === "string") {
      return `${field.currency} ${groupDigits(value)}`;
    }
    if (field?.type === "enum") {
      return field.values.find((option) => option.value === value)?.label ?? value;
    }
    return value;
  }
  if ("record" in value) return value.record.name;
  if ("date" in value) return formatDate(value.date);
  // A range is half-open, so its last day is the day before `to`.
  const { from, to } = value.range;
  if (from && to) return `from ${formatDate(from)} to ${formatDate(dayBefore(to))}`;
  if (from) return `on or after ${formatDate(from)}`;
  if (to) return `before ${formatDate(to)}`;
  throw new Error("A range with neither end reached the interpretation");
}

/** "50000000.5" → "50,000,000.5", as the page writes amounts. The digits stay exact. */
function groupDigits(amount: string): string {
  const [whole = "", fraction] = amount.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

/** A label inside a sentence: "Net IRR" → "net IRR", while "HQ city" keeps its capitals. */
function inSentence(label: string): string {
  return /^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
}
