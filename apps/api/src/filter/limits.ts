// The filter's size limits (docs/design.md §3).
//
// The model's JSON Schema can't be recursive, so it spells the tree out to these depths
// (see schema.ts). Here the same limits are measured on the raw JSON before it is parsed,
// so an over-deep filter gets a clear "[limit]" error instead of a shape mismatch.

import { type CheckError, checkError } from "./errors.ts";

export const LIMITS = {
  /** Levels of and/or/not from the top of the filter down to any condition. */
  logicDepth: 3,
  /** Relations inside relations: person → company founded → our holding is 2. */
  relationDepth: 2,
  /** Field conditions plus relation conditions. */
  conditions: 20,
} as const;

export function checkLimits(where: unknown, path = "where"): CheckError[] {
  const errors: CheckError[] = [];
  let conditions = 0;

  const visit = (node: unknown, path: string, logic: number, relations: number): void => {
    if (typeof node !== "object" || node === null) return;

    const children = logicChildren(node, path);
    if (children) {
      if (logic === LIMITS.logicDepth) {
        errors.push(
          checkError("limit", path, `and/or/not nested more than ${LIMITS.logicDepth} levels deep`),
        );
        return;
      }
      for (const [child, childPath] of children) visit(child, childPath, logic + 1, relations);
      return;
    }

    // An unapplied phrase's marker is never compiled, so it isn't a condition.
    if ("unapplied" in node) return;
    conditions++;
    if ("relation" in node) {
      if (relations === LIMITS.relationDepth) {
        errors.push(
          checkError("limit", path, `relations nested more than ${LIMITS.relationDepth} deep`),
        );
        return;
      }
      if ("where" in node) visit(node.where, `${path}.where`, logic, relations + 1);
    }
  };

  visit(where, path, 0, 0);
  if (conditions > LIMITS.conditions) {
    errors.push(
      checkError(
        "limit",
        path,
        `${conditions} conditions; at most ${LIMITS.conditions} are allowed`,
      ),
    );
  }
  return errors;
}

/** The children of an and/or/not node with their paths, or undefined for any other node. */
function logicChildren(node: object, path: string): [unknown, string][] | undefined {
  if ("not" in node) return [[node.not, `${path}.not`]];
  for (const key of ["and", "or"] as const) {
    if (key in node) {
      const list: unknown = node[key as keyof typeof node];
      return Array.isArray(list) ? list.map((child, i) => [child, `${path}.${key}[${i}]`]) : [];
    }
  }
  return undefined;
}
