// What GET /api/catalog returns (docs/api.md), generated from the registry: each record
// type's fields, the relations a condition can follow with the related record's fields,
// and the table columns.

import type { CatalogResponse, EntityInfo, FieldInfo, RelationInfo } from "@app/shared";
import { LIMITS } from "../filter/limits.ts";
import { entities, opsFor, targets } from "./index.ts";
import type { EntityDef, FieldDef, TargetDef } from "./types.ts";

export function catalog(): CatalogResponse {
  return { entities: Object.values(entities).map(entityInfo) };
}

function entityInfo(entity: EntityDef): EntityInfo {
  return {
    entity: entity.name,
    label: entity.label,
    pluralLabel: entity.pluralLabel,
    fields: fieldInfos(entity, true),
    relations: relationInfos(entity, LIMITS.relationDepth),
    columns: entity.columns.map(({ key, label, type }) => ({ key, label, type })),
  };
}

/** The relations a condition can follow from `target`, nested at most `depth` deep. */
function relationInfos(target: TargetDef, depth: number): RelationInfo[] {
  if (depth === 0) return [];
  return Object.entries(target.relations).map(([name, relation]) => {
    const related = targets[relation.target];
    return {
      name,
      label: relation.label,
      fields: fieldInfos(related, false),
      relations: relationInfos(related, depth - 1),
    };
  });
}

/**
 * Every field, so that each column's key finds its field; a record's name takes no
 * operators. A filter sorts only by the record's own fields, never a related record's.
 */
function fieldInfos(target: TargetDef, ownFields: boolean): FieldInfo[] {
  return Object.entries(target.fields).map(([name, field]) => fieldInfo(name, field, ownFields));
}

function fieldInfo(name: string, field: FieldDef, ownField: boolean): FieldInfo {
  const info: FieldInfo = {
    name,
    label: field.label,
    type: field.type,
    ops: opsFor(field),
    sortable: ownField && field.sortable,
  };
  if (field.type === "enum") {
    info.values = field.values.map(({ value, label }) => ({ value, label }));
  }
  if (field.type === "reference") info.referenceTo = field.referenceTo;
  // Only an amount in one fixed currency can be compared, so only it names that currency.
  if (field.type === "money" && typeof field.currency === "string") {
    info.currency = field.currency;
  }
  return info;
}
