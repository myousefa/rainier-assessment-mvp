// HTTP request and response shapes (docs/api.md). Types only.

import type { BoundFilter, Entity, Op, Unapplied } from "./filter.ts";

export type Organization = { id: string; name: string };

export type MeResponse = {
  organization: Organization;
  /** ISO date that relative dates count from: the org's data as-of date, or today. */
  referenceDate: string;
};

// ---- Catalog: what the page can show and filter on --------------------------

export type FieldType =
  | "enum"
  | "number"
  | "percent"
  | "money"
  | "date"
  | "boolean"
  | "text"
  | "reference";

export type FieldInfo = {
  name: string;
  label: string;
  type: FieldType;
  ops: Op[];
  /** Allowed values for enum fields. */
  values?: { value: string; label: string }[];
  /** For reference fields: the record type the field points at. */
  referenceTo?: Entity;
  /**
   * For money fields whose amounts all share one currency (ISO 4217): comparison values are in
   * this currency. Absent on money fields that mix currencies, which offer only null checks.
   */
  currency?: string;
  sortable: boolean;
};

/**
 * A table column. A column that shows a field has the field's name as its key, and the name
 * column comes first.
 */
export type ColumnInfo = { key: string; label: string; type: FieldType };

/** A relation a condition can follow to connected records, such as a fund's holdings. */
export type RelationInfo = {
  name: string;
  label: string;
  /** Fields of the related record, for conditions inside the relation. */
  fields: FieldInfo[];
  /** Relations of the related record, for nested conditions. Empty at the nesting limit. */
  relations: RelationInfo[];
};

export type EntityInfo = {
  entity: Entity;
  label: string;
  pluralLabel: string;
  fields: FieldInfo[];
  relations: RelationInfo[];
  columns: ColumnInfo[];
};

export type CatalogResponse = { entities: EntityInfo[] };

// ---- Records -----------------------------------------------------------------

/** An exact decimal amount and its ISO 4217 currency code. */
export type Money = { amount: string; currency: string };

/**
 * Money always arrives as `Money`: amounts in one column can be in different currencies.
 * Other exact decimals (percent) arrive as strings so no precision is lost.
 */
export type CellValue = string | number | boolean | Money | null;

export type RecordRow = { id: string; values: Record<string, CellValue> };

export type Page = {
  entity: Entity;
  columns: ColumnInfo[];
  rows: RecordRow[];
  /**
   * Opaque. Null on the last page. Signed over the organization and the whole filter (entity,
   * where, sort): sent with any other filter, it is rejected with 422 `bad_request`.
   */
  nextCursor: string | null;
};

// ---- Search (sentence -> records) --------------------------------------------

export type SearchRequest = { sentence: string };

export type MatchedName = {
  text: string;
  record: { id: string; type: Entity; name: string };
  /**
   * Other records the name also found: the same name apart from punctuation and legal form, or
   * a longer name that starts with the typed words (design.md §5). Shown for transparency.
   */
  alternatives: { id: string; name: string }[];
};

export type Candidate = { id: string; type: Entity; name: string; detail: string };

export type NameProblem = {
  text: string;
  problem: "ambiguous" | "not_found";
  /** Ambiguous: the matching records. Not found: suggestions. */
  candidates: Candidate[];
};

type SearchBase = { queryId: string; sentence: string };

export type SearchResponse =
  | (SearchBase & {
      status: "ok" | "partial";
      interpretation: string;
      filter: BoundFilter;
      matchedNames: MatchedName[];
      assumptions: string[];
      unapplied: Unapplied[];
      page: Page;
    })
  | (SearchBase & {
      status: "uninterpretable" | "unsupported";
      message: string;
      /** For `unsupported`: one sentence per `unapplied` phrase, in the same order. */
      problems: string[];
      unapplied: Unapplied[];
    })
  | (SearchBase & {
      status: "invalid";
      message: string;
      names: NameProblem[];
    });

export type SearchStatus = SearchResponse["status"];

// ---- Records (bound filter -> records, no model call) -------------------------

export type RecordsRequest = { filter: BoundFilter; cursor?: string | null };

export type RecordsResponse = { interpretation: string; page: Page };

// ---- Errors ------------------------------------------------------------------

export type ErrorCode =
  | "bad_request"
  | "unauthorized"
  | "model_unavailable"
  | "query_timeout"
  | "internal";

export type ErrorResponse = { error: { code: ErrorCode; message: string } };
