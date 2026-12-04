// Rebuilds a where tree one condition at a time, tracking which target each condition
// is about and where it sits, so every check can say exactly which part failed.

import type { Condition, RelationCondition, UnappliedRef, Where } from "@app/shared";
import { lookup, type TargetDef, targets } from "../registry/index.ts";

export type WhereVisitor<V, W, Leaf> = {
  /** Sees each `and` or `or` list as it is, before its items are rebuilt. */
  group?(op: "and" | "or", items: Where<V, Leaf>[], path: string): void;
  condition(node: Condition<V>, target: TargetDef, path: string): Condition<W>;
  /** Returns the relation without its `where`; that is rebuilt against the relation's target. */
  relation(
    node: RelationCondition<V, Leaf>,
    target: TargetDef,
    path: string,
  ): RelationCondition<W, Leaf>;
};

/** A draft's unapplied-phrase markers are kept as they are (see unapplied.ts). */
export function mapWhere<V, W, Leaf extends UnappliedRef = never>(
  where: Where<V, Leaf>,
  target: TargetDef,
  path: string,
  visit: WhereVisitor<V, W, Leaf>,
): Where<W, Leaf> {
  if ("unapplied" in where) return where;
  if ("and" in where) {
    visit.group?.("and", where.and, `${path}.and`);
    return {
      and: where.and.map((child, i) => mapWhere(child, target, `${path}.and[${i}]`, visit)),
    };
  }
  if ("or" in where) {
    visit.group?.("or", where.or, `${path}.or`);
    return { or: where.or.map((child, i) => mapWhere(child, target, `${path}.or[${i}]`, visit)) };
  }
  if ("not" in where) return { not: mapWhere(where.not, target, `${path}.not`, visit) };
  if ("relation" in where) {
    const node = visit.relation(where, target, path);
    const relation = lookup(target.relations, where.relation);
    // An unknown relation has no target to check its conditions against.
    if (where.where === undefined || relation === undefined) return node;
    return {
      ...node,
      where: mapWhere(where.where, targets[relation.target], `${path}.where`, visit),
    };
  }
  return visit.condition(where, target, path);
}
