// The filter: the contract between the model and the code (docs/design.md §3).
// Types only. The API validates filters at runtime with its own Zod schemas.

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

/** A phrase the filter could not express. `role` decides partial (restriction) vs unsupported. */
export type Unapplied = {
  text: string;
  reason: "no_matching_field" | "vague" | "out_of_scope" | "instruction";
  role: "restriction" | "other";
};

export type Condition<V> = { field: string; op: Op; value?: V };

/** All conditions in `where` must hold for the same related record. */
export type RelationCondition<V> = {
  relation: string;
  quantifier: "exists" | "not_exists" | "count";
  count?: { op: ComparisonOp; value: number };
  where?: Where<V>;
};

export type Where<V> =
  | { and: Where<V>[] }
  | { or: Where<V>[] }
  | { not: Where<V> }
  | Condition<V>
  | RelationCondition<V>;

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
  where?: Where<DraftValue>;
  sort?: Sort[];
  mentions: Mention[];
  unapplied: Unapplied[];
};

/** Values after binding: names are record ids, periods are exact dates. */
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

/** A checked filter with names and dates bound. The page shows it, edits it, and sends it back. */
export type BoundFilter = {
  entity: Entity;
  where?: Where<BoundValue>;
  sort?: Sort[];
};
