// The filter: the contract between the model and the code (docs/design.md §3).
// Types, plus `isDecimalAmount`: one check the page and the API share, so they accept the same
// amounts. The API validates filters at runtime with Zod schemas declared as
// `z.ZodType<FilterDraft>` and `z.ZodType<BoundFilter>`: a schema that accepts a shape these
// types don't allow then fails to compile.

/** The record types a sentence can ask for. */
export type Entity = "fund" | "asset" | "firm" | "vehicle" | "person";

export type ComparisonOp = "eq" | "gt" | "gte" | "lt" | "lte";

export type Op =
  | ComparisonOp
  | "in"
  | "is_null"
  | "is_not_null"
  | "before"
  | "after"
  | "on_or_before"
  | "on_or_after"
  | "during";

/** A calendar period as the model writes it. Code turns it into dates from the reference date. */
export type Period =
  | { year?: number; quarter?: 1 | 2 | 3 | 4; month?: number }
  | {
      relative:
        | "this_month"
        | "last_month"
        | "this_quarter"
        | "last_quarter"
        | "this_year"
        | "last_year";
    };

/** A name typed in the sentence, pointed to by `{ "ref": id }` in conditions. */
export type Mention = { id: string; text: string; types: Entity[] };

/**
 * A phrase the filter could not express. Code, not the model, decides what it does to the result:
 * - Phrases with reason `instruction` or `sort_or_limit` sit nowhere in `where` and always make
 *   the result `unsupported`.
 * - Every other phrase sits in the draft's `where` exactly once, as an `UnappliedRef`. If the path
 *   from the root passes only through `and` and `exists` relations, code drops it and the result is
 *   `partial`: leaving it out can only add rows. Anywhere else, the result is `unsupported`.
 */
export type Unapplied = {
  text: string;
  reason: "no_matching_field" | "vague" | "out_of_scope" | "sort_or_limit" | "instruction";
};

/** Draft only: marks where an unapplied phrase sat, by its index in `FilterDraft.unapplied`. */
export type UnappliedRef = { unapplied: number };

export type Condition<V> = { field: string; op: Op; value?: V };

/**
 * All conditions in `where` must hold for the same related record.
 * `count` is present exactly when the quantifier is "count".
 */
export type RelationCondition<V, Leaf = never> = { relation: string; where?: Where<V, Leaf> } & (
  | { quantifier: "exists" | "not_exists" }
  | { quantifier: "count"; count: { op: ComparisonOp; value: number } }
);

/**
 * The condition tree. `Leaf` adds a leaf type: drafts use it for `UnappliedRef`.
 * `and` and `or` each need at least one item; the checks reject an empty list.
 */
export type Where<V, Leaf = never> =
  | { and: Where<V, Leaf>[] }
  | { or: Where<V, Leaf>[] }
  | { not: Where<V, Leaf> }
  | Condition<V>
  | RelationCondition<V, Leaf>
  | Leaf;

export type Sort = { field: string; direction: "asc" | "desc" };

/** Values as the model writes them: names as mention refs, dates as periods. */
export type Ref = { ref: string };
export type DraftValue =
  | string
  | number
  | boolean
  | Ref
  | { period: Period }
  | Array<string | number | Ref>;

/** What the model returns. Untrusted until checked. */
export type FilterDraft = {
  entity: Entity;
  where?: Where<DraftValue, UnappliedRef>;
  sort?: Sort[];
  mentions: Mention[];
  unapplied: Unapplied[];
};

// Values after binding: names are record ids, periods are exact dates.

/**
 * A name bound to a record. In a filter the page sends back, only `id` is input: the API
 * checks it against the field's `referenceTo` type in the caller's organization and
 * re-reads `type` and `name`.
 */
export type RecordRef = { record: { id: string; type: Entity; name: string } };
/** ISO dates. A range is half-open: from <= d < to. */
export type DateRange = { from?: string; to?: string };
export type BoundValue =
  | string
  | number
  | boolean
  | RecordRef
  | { date: string }
  | { range: DateRange }
  | Array<string | number | RecordRef>;

/**
 * A money amount compared in a bound filter: a decimal string, digits with an optional decimal
 * point ("500000000", "12.5"), so it stays exact (docs/api.md, "Condition values"). At most 15
 * digits before the point and 2 after: past any real amount, and short enough that the
 * database never overflows comparing it.
 */
export function isDecimalAmount(text: string): boolean {
  return /^\d{1,15}(\.\d{1,2})?$/.test(text);
}

/** A checked filter with names and dates bound. The page shows it, edits it, and sends it back. */
export type BoundFilter = {
  entity: Entity;
  where?: Where<BoundValue>;
  sort?: Sort[];
};
