// The readings we chose where a sentence has two defensible meanings (design.md §9). Each
// one is fixed in code, and a result that relies on it says so as an assumption. The
// reference-date reading (§9.5) comes with the dates themselves (periods.ts).

import type { BoundFilter, BoundValue, Condition, Where } from "@app/shared";
import { mapWhere } from "../filter/walk.ts";
import { entities, type TargetName } from "../registry/index.ts";
import { formatDate } from "./periods.ts";

type Reading = { target: TargetName; text: string } & (
  | { field: string; value?: string }
  | { relation: string }
);

const READINGS: Reading[] = [
  {
    target: "asset",
    field: "strategy",
    value: "real_estate",
    text: "Real estate means the real estate strategy, real-estate loans included, not only properties.",
  },
  {
    target: "fund",
    field: "geography",
    text: "A fund's geography is its stated mandate, so a global fund doesn't count as any one region.",
  },
  {
    target: "firm",
    relation: "managed_funds",
    text: "A firm's managed funds include its closed funds.",
  },
];

/** The assumptions the filter relies on, each once, in the order the filter uses them. */
export function readingsFor(filter: BoundFilter): string[] {
  if (!filter.where) return [];
  const found = new Set<string>();
  mapWhere(filter.where, entities[filter.entity], "where", {
    condition(condition, target) {
      for (const reading of READINGS) {
        if (reading.target === target.name && "field" in reading && uses(condition, reading)) {
          found.add(reading.text);
        }
      }
      return condition;
    },
    relation(relation, target) {
      for (const reading of READINGS) {
        if (
          reading.target === target.name &&
          "relation" in reading &&
          reading.relation === relation.relation
        ) {
          found.add(reading.text);
        }
      }
      return relation;
    },
  });
  for (const date of notSince(filter.where)) {
    found.add(`A negated "since" means nothing after the period's last day, ${formatDate(date)}.`);
  }
  return [...found];
}

function uses(condition: Condition<BoundValue>, reading: { field: string; value?: string }) {
  if (condition.field !== reading.field) return false;
  if (reading.value === undefined) return true;
  const values = Array.isArray(condition.value) ? condition.value : [condition.value];
  return values.includes(reading.value);
}

/**
 * §9.1: "not valued since March" is no valuation after 31 March, so a March valuation still
 * counts as recent. The sentence's negated "since" is written as not(after), and this is the
 * date each one compares with.
 */
function notSince(where: Where<BoundValue>): string[] {
  if ("and" in where) return where.and.flatMap(notSince);
  if ("or" in where) return where.or.flatMap(notSince);
  if ("relation" in where) return where.where ? notSince(where.where) : [];
  if (!("not" in where)) return [];
  const inner = where.not;
  const date =
    "field" in inner && inner.op === "after" && isDate(inner.value) ? [inner.value.date] : [];
  return [...date, ...notSince(inner)];
}

function isDate(value: BoundValue | undefined): value is { date: string } {
  return typeof value === "object" && !Array.isArray(value) && "date" in value;
}
