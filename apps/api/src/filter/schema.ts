// The filter's shape (docs/design.md §3), as Zod schemas matching packages/shared/src/filter.ts,
// and the shape the model writes it in (wire.ts), which differs only in its and/or/not nodes.
//
// The filter schemas parse filters at runtime. The model's schema generates the JSON Schema
// its output is held to. The provider rejects recursive schemas, compiles the schema into a
// grammar of limited size, counts every optional and union-typed property against a small
// budget, and doesn't support numeric or length constraints. So:
//   - the where tree is spelled out level by level, only as deep as the size limits, and the
//     model's form has one group node per level where the filter has and, or, and not;
//   - field and relation names stay plain strings (the registry checks them afterwards);
//   - ranges such as "month is 1-12" are checked in code, not here;
//   - unions are emitted as one flat anyOf each (see `flatAnyOf`).
//
// The schemas are declared as their TypeScript types, so one that drifts fails to compile.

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
import type { WireDraft, WireWhere } from "./wire.ts";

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

const count = z.strictObject({ op: z.enum(COMPARISON_OPS), value: z.number() });

function conditionSchema<V>(value: z.ZodType<V>, id: string) {
  return z
    .strictObject({ field: z.string(), op: z.enum(OPS), value: value.optional() })
    .meta({ id });
}

/** A relation, around the where tree one relation level down. */
function relationSchema<T>(where: z.ZodType<T>) {
  return z.discriminatedUnion("quantifier", [
    z.strictObject({
      relation: z.string(),
      quantifier: z.enum(["exists", "not_exists"]),
      where: where.optional(),
    }),
    z.strictObject({
      relation: z.string(),
      quantifier: z.literal("count"),
      count,
      where: where.optional(),
    }),
  ]);
}

/**
 * A where tree spelled out to the size limits. `shapes` lists a node's shapes, given the node
 * one and/or/not level down and the node one relation level down where there are levels
 * left. Each level is one schema, shared wherever it appears, so the JSON Schema lists it
 * once under $defs, as `${idPrefix}where_<and/or/not levels left>_<relation levels left>`.
 */
function unrolled<T>(
  idPrefix: string,
  shapes: (below: {
    logic?: z.ZodType<T>;
    relation?: z.ZodType<T>;
  }) => [z.ZodType<T>, ...z.ZodType<T>[]],
): z.ZodType<T> {
  const levels = new Map<string, z.ZodType<T>>();
  const at = (logic: number, relations: number): z.ZodType<T> => {
    const key = `${logic}_${relations}`;
    const known = levels.get(key);
    if (known) return known;
    const [first, ...rest] = shapes({
      logic: logic > 0 ? at(logic - 1, relations) : undefined,
      relation: relations > 0 ? at(logic, relations - 1) : undefined,
    });
    const node =
      rest.length === 0 ? first : z.union([first, ...rest]).meta({ id: `${idPrefix}where_${key}` });
    levels.set(key, node);
    return node;
  };
  return at(LIMITS.logicDepth, LIMITS.relationDepth);
}

/** The filter's where tree for one kind of value. `leaf` adds a leaf shape, as drafts do. */
function whereSchema<V, Leaf = never>(
  value: z.ZodType<V>,
  idPrefix: string,
  leaf?: z.ZodType<Leaf>,
): z.ZodType<Where<V, Leaf>> {
  const condition = conditionSchema(value, `${idPrefix}condition`);
  return unrolled<Where<V, Leaf>>(idPrefix, ({ logic, relation }) => [
    condition,
    ...(leaf ? [leaf] : []),
    ...(relation ? [relationSchema(relation)] : []),
    ...(logic
      ? [
          z.strictObject({ and: z.array(logic) }),
          z.strictObject({ or: z.array(logic) }),
          z.strictObject({ not: logic }),
        ]
      : []),
  ]);
}

/** The where tree as the model writes it: one group node per level for and, or, and not. */
function wireWhereSchema(): z.ZodType<WireWhere> {
  const condition = conditionSchema(draftValue, "condition");
  return unrolled<WireWhere>("", ({ logic, relation }) => [
    condition,
    unappliedRef,
    ...(relation ? [relationSchema(relation)] : []),
    ...(logic
      ? [z.strictObject({ group: z.enum(["and", "or", "not"]), items: z.array(logic) })]
      : []),
  ]);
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

/** The model's draft, once its groups are and, or, and not again (wire.ts). */
export const filterDraftSchema: z.ZodType<FilterDraft> = z.strictObject({
  entity,
  where: whereSchema<DraftValue, UnappliedRef>(draftValue, "draft_", unappliedRef).optional(),
  sort: z.array(sort).optional(),
  mentions: z.array(mention),
  unapplied: z.array(unapplied),
});

/**
 * What the model writes, as its JSON Schema holds it to. Answers are parsed as drafts, after
 * their groups are converted (wire.ts).
 */
export const wireDraftSchema: z.ZodType<WireDraft> = z.strictObject({
  entity,
  where: wireWhereSchema().optional(),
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
export const wireDraftJsonSchema = z.toJSONSchema(wireDraftSchema, { override: flatAnyOf });
delete wireDraftJsonSchema.$schema;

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
