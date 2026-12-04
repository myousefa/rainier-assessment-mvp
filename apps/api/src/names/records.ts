// The records a filter sent by the page names (docs/api.md, /api/records). In each record
// reference only the id is input: it must be a record of the field's type in the caller's
// organization, and its type and name are read again from the database.

import type { BoundFilter, BoundValue, Entity, RecordRef } from "@app/shared";
import { join, type OrgDb, raw, sql } from "../db/index.ts";
import { mapWhere } from "../filter/walk.ts";
import { newScope, rowConditions } from "../query/where.ts";
import { entities, type FieldDef, lookup } from "../registry/index.ts";

export type Reread = { ok: true; filter: BoundFilter } | { ok: false; unknownIds: string[] };

export async function rereadRecords(
  db: OrgDb,
  orgId: string,
  filter: BoundFilter,
): Promise<Reread> {
  if (!filter.where) return { ok: true, filter };

  const wanted = new Map<Entity, Set<string>>();
  mapReferences(filter, (type, ref) => {
    wanted.set(type, (wanted.get(type) ?? new Set()).add(ref.record.id));
    return ref;
  });

  const names = new Map<string, string>();
  for (const [type, ids] of wanted) {
    for (const { key, name } of await namesOf(db, orgId, type, [...ids])) names.set(key, name);
  }

  const unknownIds: string[] = [];
  const where = mapReferences(filter, (type, { record: { id } }) => {
    const name = names.get(`${type} ${id}`);
    if (name === undefined) unknownIds.push(id);
    return { record: { id, type, name: name ?? "" } };
  });
  return unknownIds.length > 0
    ? { ok: false, unknownIds }
    : { ok: true, filter: { ...filter, where } };
}

/** The where tree with each record reference replaced, as the field it sits in needs. */
function mapReferences(
  filter: BoundFilter,
  replace: (type: Entity, ref: RecordRef) => RecordRef,
): BoundFilter["where"] {
  if (!filter.where) return undefined;
  return mapWhere<BoundValue, BoundValue>(filter.where, entities[filter.entity], "where", {
    condition(condition, target) {
      const field = lookup(target.fields, condition.field);
      if (!isReference(field) || condition.value === undefined) return condition;
      const type = field.referenceTo;
      const { value } = condition;
      const replaced = Array.isArray(value)
        ? value.map((item) => (isRecordRef(item) ? replace(type, item) : item))
        : isRecordRef(value)
          ? replace(type, value)
          : value;
      return { ...condition, value: replaced };
    },
    relation: (relation) => relation,
  });
}

/** Each record of the type among the ids, keyed by "type id", with its name. */
async function namesOf(db: OrgDb, orgId: string, type: Entity, ids: string[]) {
  const entity = entities[type];
  const name = entity.fields[entity.nameField];
  if (!name) throw new Error(`${type} has no name field`);
  // The record's own kind counts too: a fund's legal entity is not a vehicle.
  const conditions = [
    ...rowConditions(entity, "t", newScope(orgId)),
    sql`t.id = ANY(${ids}::uuid[])`,
  ];
  const rows = await db.query<{ id: string; name: string }>(sql`
    SELECT t.id, ${raw(name.sql("t"))} AS name
    FROM ${raw(entity.from("t"))}
    WHERE ${join(conditions, " AND ")}`);
  return rows.map((row) => ({ key: `${type} ${row.id}`, name: row.name }));
}

function isReference(
  field: FieldDef | undefined,
): field is Extract<FieldDef, { type: "reference" }> {
  return field?.type === "reference";
}

function isRecordRef(value: BoundValue): value is RecordRef {
  return typeof value === "object" && !Array.isArray(value) && "record" in value;
}
