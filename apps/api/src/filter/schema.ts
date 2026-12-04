// The filter's shape (docs/design.md §3), as Zod schemas matching packages/shared/src/filter.ts.
//
// One definition does two jobs: it parses filters at runtime, and it generates the JSON
// Schema the model's output is held to. The provider rejects recursive schemas, counts
// every optional and union-typed property against a small budget, and doesn't support
// numeric or length constraints. So:
//   - the where tree is spelled out level by level, only as deep as the size limits;
//   - field and relation names stay plain strings (the registry checks them afterwards);
//   - ranges such as "month is 1-12" are checked in code, not here.

import type {
  BoundFilter,
  BoundValue,
  ComparisonOp,
  DraftValue,
  Entity,
  FilterDraft,
  Op,
  Where,
} from "@app/shared";
import { z } from "zod";
import { LIMITS } from "./limits.ts";

export const ENTITIES = [
  "fund",
  "asset",
  "firm",
  "vehicle",
  "person",
] as const satisfies readonly Entity[];

export const COMPARISON_OPS = [
  "eq",
  "gt",
  "gte",
  "lt",
  "lte",
] as const satisfies readonly ComparisonOp[];

const OPS = [
  ...COMPARISON_OPS,
  "in",
  "is_null",
  "is_not_null",
  "before",
  "after",
  "on_or_before",
  "on_or_after",
  "during",
] as const satisfies readonly Op[];

const entity = z.enum(ENTITIES);

// ---- Values ----------------------------------------------------------------------

const ref = z.strictObject({ ref: z.string() });

const period = z.union([
  z.strictObject({
    year: z.number().optional(),
    quarter: z.literal([1, 2, 3, 4]).optional(),
    month: z.number().optional(),
  }),
  z.strictObject({
    relative: z.enum([
      "this_month",
      "last_month",
      "this_quarter",
      "last_quarter",
      "this_year",
      "last_year",
    ]),
  }),
]);

/** Values as the model writes them: names as mention refs, dates as periods. */
const draftValue = z
  .union([
    z.string(),
    z.number(),
    z.boolean(),
    ref,
    z.strictObject({ period }),
    z.array(z.union([z.string(), ref])),
  ])
  .meta({ id: "value" });

const isoDate = z.iso.date();
const recordRef = z.strictObject({
  record: z.strictObject({ id: z.uuid(), type: entity, name: z.string() }),
});

/** Values after binding: record ids and exact dates. */
const boundValue = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  recordRef,
  z.strictObject({ date: isoDate }),
  z.strictObject({ range: z.strictObject({ from: isoDate.optional(), to: isoDate.optional() }) }),
  z.array(z.union([z.string(), recordRef])),
]);

// ---- The where tree ----------------------------------------------------------------

/**
 * The where tree for one kind of value, spelled out to the size limits. Each level is
 * one schema, shared wherever it appears, so the JSON Schema lists it once under $defs.
 */
function whereSchema<V>(value: z.ZodType<V>, idPrefix: string): z.ZodType<Where<V>> {
  const condition = z
    .strictObject({ field: z.string(), op: z.enum(OPS), value: value.optional() })
    .meta({ id: `${idPrefix}condition` });
  const count = z.strictObject({ op: z.enum(COMPARISON_OPS), value: z.number() });
  const levels = new Map<string, z.ZodType<Where<V>>>();

  /** A node with `logic` levels of and/or/not and `relations` levels of relations left. */
  const at = (logic: number, relations: number): z.ZodType<Where<V>> => {
    const key = `${logic}_${relations}`;
    const known = levels.get(key);
    if (known) return known;

    const options: z.ZodType<Where<V>>[] = [condition];
    if (relations > 0) {
      options.push(
        z.strictObject({
          relation: z.string(),
          quantifier: z.enum(["exists", "not_exists", "count"]),
          count: count.optional(),
          where: at(logic, relations - 1).optional(),
        }),
      );
    }
    if (logic > 0) {
      const child = at(logic - 1, relations);
      options.push(
        z.strictObject({ and: z.array(child) }),
        z.strictObject({ or: z.array(child) }),
        z.strictObject({ not: child }),
      );
    }
    const node =
      options.length === 1 ? condition : z.union(options).meta({ id: `${idPrefix}where_${key}` });
    levels.set(key, node);
    return node;
  };

  return at(LIMITS.logicDepth, LIMITS.relationDepth);
}

// ---- Filters -----------------------------------------------------------------------

const sort = z.strictObject({ field: z.string(), direction: z.enum(["asc", "desc"]) });

const mention = z.strictObject({
  id: z.string(),
  text: z.string(),
  types: z.array(entity).min(1),
});

const unapplied = z.strictObject({
  text: z.string(),
  reason: z.enum(["no_matching_field", "vague", "out_of_scope", "instruction"]),
  role: z.enum(["restriction", "other"]),
});

/** What the model returns. */
export const filterDraftSchema = z.strictObject({
  entity,
  where: whereSchema<DraftValue>(draftValue, "").optional(),
  sort: z.array(sort).optional(),
  mentions: z.array(mention),
  unapplied: z.array(unapplied),
}) satisfies z.ZodType<FilterDraft>;

/** What the page sends back to /api/records. Never shown to the model. */
export const boundFilterSchema = z.strictObject({
  entity,
  where: whereSchema<BoundValue>(boundValue, "bound_").optional(),
  sort: z.array(sort).optional(),
}) satisfies z.ZodType<BoundFilter>;

/** The JSON Schema the model's output is held to. */
export const filterDraftJsonSchema = z.toJSONSchema(filterDraftSchema);
