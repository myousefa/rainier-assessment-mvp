// The field registry's shapes. The registry is the single description of what a filter
// can say. The model's field list, the checks, the SQL fragments, and GET /api/catalog
// are all generated from it, so adding a field is one entry in one target file.

import type { DraftValue, Entity, FieldType, Where } from "@app/shared";

/** Relation-only targets are reached through a relation and are never returned as rows. */
export type TargetName = Entity | "holding" | "relationship" | "fund_entity";

/**
 * A SQL expression for one row of a target, given the row's table alias. Only fixed text
 * goes here: values are always bind parameters, added by the compiler.
 */
export type Sql = (alias: string) => string;

export type EnumValue = { value: string; label: string; synonyms?: string[] };

type FieldBase = {
  label: string;
  /** Shown to the model in the field list. */
  description: string;
  sql: Sql;
  /** Words a user might write for this field ("IRR" for net_irr). */
  synonyms: string[];
  sortable: boolean;
  /** Unknown (NULL) is possible. Only nullable fields take is_null and is_not_null. */
  nullable: boolean;
  /** False for a record's own name: names are matched through mentions, never as values. */
  filterable: boolean;
};

/**
 * An amount's ISO 4217 currency: one fixed code for every row, or SQL for the row's own
 * code. Only amounts in one fixed currency can be compared (design.md §8).
 */
type Currency = { currency: string | Sql };

export type FieldDef = FieldBase &
  (
    | { type: "enum"; values: readonly EnumValue[] }
    | { type: "reference"; referenceTo: Entity }
    | ({ type: "money" } & Currency)
    | {
        type: "number";
        /** A year, stored as a smallint: only whole numbers from 1000 to 9999 compare. */
        year?: true;
      }
    | { type: Exclude<FieldType, "enum" | "reference" | "money" | "number"> }
  );

export type RelationDef = {
  target: TargetName;
  label: string;
  description: string;
  /** Joins a related row (inner alias) to the row it belongs to (outer alias). */
  on: (outer: string, inner: string) => string;
};

/** A phrase with a fixed meaning, set here rather than left to the model. */
export type VocabularyEntry = { phrases: string[]; means: Where<DraftValue> };

export type TargetDef = {
  name: TargetName;
  label: string;
  description: string;
  /** The FROM item for one row of the target, under the given alias. */
  from: Sql;
  /** Which rows of the table are this target's, when the table holds more than one kind. */
  rowCondition?: Sql;
  fields: Record<string, FieldDef>;
  relations: Record<string, RelationDef>;
  vocabulary: VocabularyEntry[];
};

/** A page column. A money cell carries its currency, since one column can mix currencies. */
export type ColumnDef = { key: string; label: string; sql: Sql } & (
  | ({ type: "money" } & Currency)
  | { type: Exclude<FieldType, "money"> }
);

/** A record type a sentence can ask for: a tab in the page. */
export type EntityDef = TargetDef & {
  name: Entity;
  pluralLabel: string;
  /** The field that names a record: the default sort and the resolver's match column. */
  nameField: string;
  columns: ColumnDef[];
};

// ---- Helpers for writing entries -----------------------------------------------------

type Defaulted = "synonyms" | "sortable" | "filterable";
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type FieldInput = DistributiveOmit<FieldDef, Defaulted> & Partial<Pick<FieldBase, Defaulted>>;

/** A field entry, filterable and unsorted unless it says otherwise. */
export function field(input: FieldInput): FieldDef {
  return { synonyms: [], sortable: false, filterable: true, ...input };
}

/** A column of the target's own table. */
export const column =
  (name: string): Sql =>
  (alias) =>
    `${alias}.${name}`;

/** A column of the target's metrics view, joined in its `from` as `<alias>_m`. */
export const metric =
  (name: string): Sql =>
  (alias) =>
    `${alias}_m.${name}`;

/** A page column that shows a field as it is stored, keyed by the field's name. */
export function columnOf(fields: Record<string, FieldDef>, key: string): ColumnDef {
  const def = fields[key];
  if (!def) throw new Error(`No field ${key} to show as a column`);
  const { label, sql } = def;
  return def.type === "money"
    ? { key, label, sql, type: def.type, currency: def.currency }
    : { key, label, sql, type: def.type };
}
