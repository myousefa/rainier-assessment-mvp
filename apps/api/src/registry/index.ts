// The field registry (docs/data-model.md §6): every record type, relation target, field,
// relation, page column, and fixed phrase a filter can use.

import type { Entity, FieldType, Op } from "@app/shared";
import { asset } from "./targets/asset.ts";
import { firm } from "./targets/firm.ts";
import { fund } from "./targets/fund.ts";
import { fundEntity } from "./targets/fund-entity.ts";
import { holding } from "./targets/holding.ts";
import { person } from "./targets/person.ts";
import { relationship } from "./targets/relationship.ts";
import { vehicle } from "./targets/vehicle.ts";
import type { EntityDef, FieldDef, TargetDef, TargetName } from "./types.ts";

export type * from "./types.ts";
export { matchEnumValue } from "./values.ts";

/** The record types, in the order the page shows them as tabs. */
export const entities: Record<Entity, EntityDef> = { fund, asset, firm, vehicle, person };

export const targets: Record<TargetName, TargetDef> = {
  ...entities,
  holding,
  relationship,
  fund_entity: fundEntity,
};

/**
 * The registry entry a filter names: a field, relation, or sort key. Only the record's own
 * keys count, so a name such as "constructor" or "__proto__" finds nothing instead of a
 * member of Object's prototype. Every name that comes from a filter is looked up here.
 */
export function lookup<T>(entries: Record<string, T>, name: string): T | undefined {
  return Object.hasOwn(entries, name) ? entries[name] : undefined;
}

const NULL_OPS: readonly Op[] = ["is_null", "is_not_null"];

/** Operators by field type (docs/design.md §3). */
const OPS_BY_TYPE: Record<FieldType, readonly Op[]> = {
  enum: ["eq", "in", ...NULL_OPS],
  number: ["eq", "gt", "gte", "lt", "lte", ...NULL_OPS],
  percent: ["eq", "gt", "gte", "lt", "lte", ...NULL_OPS],
  date: ["before", "after", "on_or_before", "on_or_after", "during", ...NULL_OPS],
  boolean: ["eq"],
  reference: ["eq", "in"],
  // Exact matches only: text search is outside the filter language (design §8).
  text: ["eq", "in", ...NULL_OPS],
  // Amounts in one fixed currency compare like numbers (see opsFor); mixed ones can't (design §8).
  money: NULL_OPS,
};

/**
 * The operators a field takes: none for a name, no null checks on a field that is never unknown.
 * Money in one fixed currency compares like a number, but only in a bound filter: a draft can't
 * compare money (check-fields.ts), and the model's field list shows it null checks only.
 */
export function opsFor(field: FieldDef): Op[] {
  if (!field.filterable) return [];
  const fixedCurrency = field.type === "money" && typeof field.currency === "string";
  const ops = fixedCurrency ? OPS_BY_TYPE.number : OPS_BY_TYPE[field.type];
  return ops.filter((op) => field.nullable || !NULL_OPS.includes(op));
}
