// A checked, bound where tree to SQL (design.md §2, step 5). Every piece of SQL text comes
// from the registry or from this file; every value is a bind parameter.
//
// Unknown values (design.md §3): a comparison with NULL is never true, so an unknown IRR is
// not "at least 15%". `not` must still include the unknowns, so it compiles to IS NOT TRUE,
// which holds for false and for unknown alike.

import type {
  BoundValue,
  ComparisonOp,
  Condition,
  DateRange,
  RecordRef,
  RelationCondition,
  Where,
} from "@app/shared";
import { join, raw, type Sql, sql } from "../db/index.ts";
import { lookup, type TargetDef, targets } from "../registry/index.ts";

/** What every part of one query shares: the organization, and fresh table aliases. */
export type Scope = { orgId: string; alias(): string };

export function newScope(orgId: string): Scope {
  let count = 0;
  return { orgId, alias: () => `t${count++}` };
}

/** The conditions every row of a target meets: its organization, and the target's own kind. */
export function rowConditions(target: TargetDef, alias: string, scope: Scope): Sql[] {
  const organization = sql`${raw(`${alias}.organization_id`)} = ${scope.orgId}`;
  return target.rowCondition ? [organization, raw(target.rowCondition(alias))] : [organization];
}

export function compileWhere(
  where: Where<BoundValue>,
  target: TargetDef,
  alias: string,
  scope: Scope,
): Sql {
  if ("and" in where) return group(where.and, "AND", target, alias, scope);
  if ("or" in where) return group(where.or, "OR", target, alias, scope);
  if ("not" in where) return sql`(${compileWhere(where.not, target, alias, scope)}) IS NOT TRUE`;
  if ("relation" in where) return compileRelation(where, target, alias, scope);
  return compileCondition(where, target, alias);
}

function group(
  items: Where<BoundValue>[],
  joiner: "AND" | "OR",
  target: TargetDef,
  alias: string,
  scope: Scope,
): Sql {
  // The checks reject an empty list, which would mean "no records" for or and "all" for and.
  if (items.length === 0) throw new Error(`An empty ${joiner} list reached the compiler`);
  const parts = items.map((item) => compileWhere(item, target, alias, scope));
  return sql`(${join(parts, ` ${joiner} `)})`;
}

/** EXISTS keeps each row once, however many related records match (design.md §3). */
function compileRelation(
  node: RelationCondition<BoundValue>,
  target: TargetDef,
  alias: string,
  scope: Scope,
): Sql {
  const relation = lookup(target.relations, node.relation);
  if (!relation) throw new Error(`${target.name} has no relation ${node.relation}`);
  const related = targets[relation.target];
  const inner = scope.alias();
  const conditions = [
    ...rowConditions(related, inner, scope),
    raw(relation.on(alias, inner)),
    ...(node.where ? [compileWhere(node.where, related, inner, scope)] : []),
  ];
  const rows = sql`FROM ${raw(related.from(inner))} WHERE ${join(conditions, " AND ")}`;
  switch (node.quantifier) {
    case "exists":
      return sql`EXISTS (SELECT 1 ${rows})`;
    case "not_exists":
      return sql`NOT EXISTS (SELECT 1 ${rows})`;
    case "count":
      return sql`(SELECT count(*) ${rows}) ${raw(SYMBOLS[node.count.op])} ${node.count.value}`;
  }
}

const SYMBOLS: Record<ComparisonOp, string> = { eq: "=", gt: ">", gte: ">=", lt: "<", lte: "<=" };

function compileCondition(node: Condition<BoundValue>, target: TargetDef, alias: string): Sql {
  const field = lookup(target.fields, node.field);
  if (!field) throw new Error(`${target.name} has no field ${node.field}`);
  const value = raw(field.sql(alias));
  switch (node.op) {
    case "is_null":
      return sql`${value} IS NULL`;
    case "is_not_null":
      return sql`${value} IS NOT NULL`;
    case "in":
      return sql`${value} = ANY(${listOf(node.value)})`;
    case "before":
      return sql`${value} < ${dateOf(node.value)}`;
    case "after":
      return sql`${value} > ${dateOf(node.value)}`;
    case "on_or_before":
      return sql`${value} <= ${dateOf(node.value)}`;
    case "on_or_after":
      return sql`${value} >= ${dateOf(node.value)}`;
    case "during": {
      const { from, to } = rangeOf(node.value);
      const bounds = [
        ...(from ? [sql`${value} >= ${from}`] : []),
        ...(to ? [sql`${value} < ${to}`] : []),
      ];
      return sql`(${join(bounds, " AND ")})`;
    }
    default:
      return sql`${value} ${raw(SYMBOLS[node.op])} ${scalarOf(node.value)}`;
  }
}

// ---- Values, as the checks left them -----------------------------------------------------

/** A comparison value: a record by its id; a number, text, decimal string, or boolean as is. */
function scalarOf(value: BoundValue | undefined): string | number | boolean {
  if (isRecordRef(value)) return value.record.id;
  if (typeof value === "object" || value === undefined) throw unexpected(value);
  return value;
}

function listOf(value: BoundValue | undefined): (string | number)[] {
  if (!Array.isArray(value)) throw unexpected(value);
  return value.map((item) => (isRecordRef(item) ? item.record.id : item));
}

function dateOf(value: BoundValue | undefined): string {
  if (typeof value !== "object" || !("date" in value)) throw unexpected(value);
  return value.date;
}

function rangeOf(value: BoundValue | undefined): DateRange {
  if (typeof value !== "object" || !("range" in value)) throw unexpected(value);
  return value.range;
}

function isRecordRef(value: BoundValue | undefined): value is RecordRef {
  return typeof value === "object" && !Array.isArray(value) && "record" in value;
}

function unexpected(value: BoundValue | undefined): Error {
  return new Error(`A checked filter has an unexpected value: ${JSON.stringify(value)}`);
}
