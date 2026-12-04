// The filter draft as the model writes it (design.md §4). The provider compiles the enforced
// JSON Schema into a grammar, and the where tree is spelled out level by level, so every
// reference from one level to the next adds to the grammar's size. In the model's output,
// and, or, and not are therefore one node, {"group": "and" | "or" | "not", "items": [...]},
// with one reference to the level below instead of three.
//
// Only the model's input and output use this form. The answer is converted to a FilterDraft
// before any check runs, and check errors are pointed back at the model's own output.

import type {
  ComparisonOp,
  Condition,
  DraftValue,
  FilterDraft,
  UnappliedRef,
  Where,
} from "@app/shared";
import { type CheckError, type CheckResult, checkError } from "./errors.ts";

export type WireGroup = { group: "and" | "or" | "not"; items: WireWhere[] };

export type WireRelation = { relation: string; where?: WireWhere } & (
  | { quantifier: "exists" | "not_exists" }
  | { quantifier: "count"; count: { op: ComparisonOp; value: number } }
);

export type WireWhere = WireGroup | Condition<DraftValue> | WireRelation | UnappliedRef;

export type WireDraft = Omit<FilterDraft, "where"> & { where?: WireWhere };

// ---- The model's answer to a draft ------------------------------------------------------

/**
 * The model's parsed JSON with each group turned into and, or, or not, still unchecked: the
 * shape checks run on the result. A not group needs exactly one item. Any other node is left
 * as it is, for the shape checks to judge. Conditions, relations, and markers are the same
 * in both forms, and so a draft already in the filter's form, as the fake model's recordings
 * are, passes through unchanged.
 */
export function fromWire(json: unknown): CheckResult<unknown> {
  if (!isObject(json) || !("where" in json)) return { ok: true, value: json };
  const errors: CheckError[] = [];
  const where = whereFromWire(json.where, "where", errors);
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: { ...json, where } };
}

function whereFromWire(node: unknown, path: string, errors: CheckError[]): unknown {
  if (!isObject(node)) return node;
  if (isGroup(node)) {
    const items = node.items.map((item, i) => whereFromWire(item, `${path}.items[${i}]`, errors));
    switch (node.group) {
      case "and":
        return { and: items };
      case "or":
        return { or: items };
      case "not":
        if (items.length !== 1) {
          errors.push(
            checkError("shape", `${path}.items`, `a not group takes one item, not ${items.length}`),
          );
        }
        return { not: items[0] };
    }
  }
  if ("relation" in node && "where" in node) {
    return { ...node, where: whereFromWire(node.where, `${path}.where`, errors) };
  }
  return node;
}

function isGroup(node: object): node is { group: WireGroup["group"]; items: unknown[] } {
  const { group, items, ...rest } = node as Record<string, unknown>;
  return (
    (group === "and" || group === "or" || group === "not") &&
    Array.isArray(items) &&
    Object.keys(rest).length === 0
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A check error's place in the draft, as the place in the model's output: and[i] and or[i]
 * are items[i], a not's child is items[0], and the list itself is items. Paths quoted in the
 * message are rewritten too.
 */
export function atWirePath(error: CheckError): CheckError {
  return { ...error, path: wirePaths(error.path), message: wirePaths(error.message) };
}

function wirePaths(text: string): string {
  return text.replace(/\bwhere(?:\.\w+|\[\d+\])*/g, (path) =>
    path.replace(/\.(?:and|or)(?=[.[]|$)/g, ".items").replace(/\.not(?=[.[]|$)/g, ".items[0]"),
  );
}

// ---- A draft in the model's form ---------------------------------------------------------

/** A draft as the model would write it: for the worked examples in its instructions. */
export function toWire({ entity, where, sort, mentions, unapplied }: FilterDraft): WireDraft {
  return {
    entity,
    ...(where && { where: whereToWire(where) }),
    ...(sort && { sort }),
    mentions,
    unapplied,
  };
}

export function whereToWire(where: Where<DraftValue, UnappliedRef>): WireWhere {
  if ("and" in where) return { group: "and", items: where.and.map(whereToWire) };
  if ("or" in where) return { group: "or", items: where.or.map(whereToWire) };
  if ("not" in where) return { group: "not", items: [whereToWire(where.not)] };
  if ("relation" in where) {
    const { where: inner, ...relation } = where;
    return inner ? { ...relation, where: whereToWire(inner) } : relation;
  }
  return where;
}
