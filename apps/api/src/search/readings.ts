// The readings we chose where a sentence has two defensible meanings (design.md §9), and the
// rule that `not` includes unknown values (§3). Each one is fixed in code, and a result that
// relies on it says so as an assumption. The reference-date reading (§9.5) comes with the
// dates themselves (periods.ts).

import type { BoundFilter, BoundValue, Condition, Where } from "@app/shared";
import { formatDate } from "../dates.ts";
import { mapWhere } from "../filter/walk.ts";
import { entities, type TargetName } from "../registry/index.ts";

/** A reading of a field, or of one of its values when `value` is given. */
type FieldReading = { target: TargetName; field: string; value?: string; text: string };
type RelationReading = { target: TargetName; relation: string; text: string };

const FIELD_READINGS: FieldReading[] = [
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
];

const RELATION_READINGS: RelationReading[] = [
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
      for (const reading of FIELD_READINGS) {
        if (reading.target === target.name && uses(condition, reading)) found.add(reading.text);
      }
      return condition;
    },
    relation(relation, target) {
      for (const reading of RELATION_READINGS) {
        if (reading.target === target.name && reading.relation === relation.relation) {
          found.add(reading.text);
        }
      }
      return relation;
    },
  });
  const negations = negated(filter.where);
  for (const inner of negations) {
    // §9.1: "not valued since March" is no valuation after 31 March, so a March valuation still
    // counts as recent. The sentence's negated "since" is written as not(after).
    if ("field" in inner && inner.op === "after" && isDate(inner.value)) {
      const date = formatDate(inner.value.date);
      found.add(`A negated "since" means nothing after the period's last day, ${date}.`);
    }
  }
  if (negations.length > 0) found.add(NOT_INCLUDES_UNKNOWN);
  return [...found];
}

// §3: an unknown value never matches a condition, so `not` includes it.
const NOT_INCLUDES_UNKNOWN = "A negated condition also matches records where the value is unknown.";

function uses(condition: Condition<BoundValue>, reading: FieldReading) {
  if (condition.field !== reading.field) return false;
  if (reading.value === undefined) return true;
  const values = Array.isArray(condition.value) ? condition.value : [condition.value];
  return values.includes(reading.value);
}

/** What each `not` in the tree negates, outermost first. */
function negated(where: Where<BoundValue>): Where<BoundValue>[] {
  if ("and" in where) return where.and.flatMap(negated);
  if ("or" in where) return where.or.flatMap(negated);
  if ("relation" in where) return where.where ? negated(where.where) : [];
  if ("not" in where) return [where.not, ...negated(where.not)];
  return [];
}

function isDate(value: BoundValue | undefined): value is { date: string } {
  return typeof value === "object" && !Array.isArray(value) && "date" in value;
}
