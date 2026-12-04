// The filter's shape (docs/design.md §3), as Zod schemas matching packages/shared/src/filter.ts.
//
// One definition does two jobs: it parses filters at runtime, and it generates the JSON
// Schema the model's output is held to. The provider rejects recursive schemas, counts
// every optional and union-typed property against a small budget, and doesn't support
// numeric or length constraints. So:
//   - the where tree is spelled out level by level, only as deep as the size limits;
//   - field and relation names stay plain strings (the registry checks them afterwards);
//   - ranges such as "month is 1-12" are checked in code, not here;
//   - unions are emitted as one flat anyOf each (see `flatAnyOf`).
//
// The schemas are declared as the shared types, so one that drifts from them fails to compile.

import type {
  BoundFilter,
  BoundValue,
  ComparisonOp,
  DraftValue,
  Entity,
  FilterDraft,
  Op,
  UnappliedRef,
  Where,
} from "@app/shared";
import { z } from "zod";
import { LIMITS } from "./limits.ts";

const ENTITIES = [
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

/** Draft only: where an unapplied phrase sat, by its index in the draft's `unapplied`. */
const unappliedRef = z.strictObject({ unapplied: z.number() }).meta({ id: "unapplied_ref" });

/**
 * The where tree for one kind of value, spelled out to the size limits. Each level is
 * one schema, shared wherever it appears, so the JSON Schema lists it once under $defs.
 * `leaf` adds a leaf shape, as drafts do for unapplied phrases.
 */
function whereSchema<V, Leaf = never>(
  value: z.ZodType<V>,
  idPrefix: string,
  leaf?: z.ZodType<Leaf>,
): z.ZodType<Where<V, Leaf>> {
  const condition = z
    .strictObject({ field: z.string(), op: z.enum(OPS), value: value.optional() })
    .meta({ id: `${idPrefix}condition` });
  const count = z.strictObject({ op: z.enum(COMPARISON_OPS), value: z.number() });
  const levels = new Map<string, z.ZodType<Where<V, Leaf>>>();

  /** A node with `logic` levels of and/or/not and `relations` levels of relations left. */
  const at = (logic: number, relations: number): z.ZodType<Where<V, Leaf>> => {
    const key = `${logic}_${relations}`;
    const known = levels.get(key);
    if (known) return known;

    const options: z.ZodType<Where<V, Leaf>>[] = leaf ? [condition, leaf] : [condition];
    if (relations > 0) {
      const where = at(logic, relations - 1).optional();
      options.push(
        z.discriminatedUnion("quantifier", [
          z.strictObject({
            relation: z.string(),
            quantifier: z.enum(["exists", "not_exists"]),
            where,
          }),
          z.strictObject({ relation: z.string(), quantifier: z.literal("count"), count, where }),
        ]),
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
  reason: z.enum(["no_matching_field", "vague", "out_of_scope", "sort_or_limit", "instruction"]),
});

/** What the model returns. */
export const filterDraftSchema: z.ZodType<FilterDraft> = z.strictObject({
  entity,
  where: whereSchema<DraftValue, UnappliedRef>(draftValue, "", unappliedRef).optional(),
  sort: z.array(sort).optional(),
  mentions: z.array(mention),
  unapplied: z.array(unapplied),
});

/** What the page sends back to /api/records. Never shown to the model. */
export const boundFilterSchema: z.ZodType<BoundFilter> = z.strictObject({
  entity,
  where: whereSchema<BoundValue>(boundValue, "bound_").optional(),
  sort: z.array(sort).optional(),
});

/**
 * The JSON Schema the model's output is held to. `$schema` only names the dialect and
 * constrains nothing, so it isn't sent.
 */
export const filterDraftJsonSchema = z.toJSONSchema(filterDraftSchema, { override: flatAnyOf });
delete filterDraftJsonSchema.$schema;

/**
 * The provider accepts anyOf but not oneOf, which Zod emits for a discriminated union, and
 * counts every union against a small budget. So a union directly inside another (a
 * relation's two shapes inside a where node) is merged into it: the same choices in one
 * anyOf. A discriminated union's options never overlap, so anyOf means what oneOf did.
 */
function flatAnyOf({ jsonSchema }: { jsonSchema: z.core.JSONSchema.BaseSchema }): void {
  const options = jsonSchema.anyOf ?? jsonSchema.oneOf;
  if (!options) return;
  delete jsonSchema.oneOf;
  jsonSchema.anyOf = options.flatMap((option) => {
    const isBareUnion =
      typeof option === "object" &&
      Object.keys(option).every((key) => key === "anyOf" || key === "oneOf");
    return isBareUnion ? (option.anyOf ?? option.oneOf ?? []) : [option];
  });
}
