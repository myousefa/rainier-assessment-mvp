// Rebuilds a where tree one condition at a time, tracking which target each condition
// is about and where it sits, so every check can say exactly which part failed.

import type { Condition, RelationCondition, Where } from "@app/shared";
import { type TargetDef, targets } from "../registry/index.ts";

export type WhereVisitor<V, W> = {
  condition(node: Condition<V>, target: TargetDef, path: string): Condition<W>;
  /** Returns the relation without its `where`; that is rebuilt against the relation's target. */
  relation(node: RelationCondition<V>, target: TargetDef, path: string): RelationCondition<W>;
};

export function mapWhere<V, W>(
  where: Where<V>,
  target: TargetDef,
  path: string,
  visit: WhereVisitor<V, W>,
): Where<W> {
  if ("and" in where) {
    return {
      and: where.and.map((child, i) => mapWhere(child, target, `${path}.and[${i}]`, visit)),
    };
  }
  if ("or" in where) {
    return { or: where.or.map((child, i) => mapWhere(child, target, `${path}.or[${i}]`, visit)) };
  }
  if ("not" in where) return { not: mapWhere(where.not, target, `${path}.not`, visit) };
  if ("relation" in where) {
    const node = visit.relation(where, target, path);
    const relation = target.relations[where.relation];
    // An unknown relation has no target to check its conditions against.
    if (where.where === undefined || relation === undefined) return node;
    return {
      ...node,
      where: mapWhere(where.where, targets[relation.target], `${path}.where`, visit),
    };
  }
  return visit.condition(where, target, path);
}
