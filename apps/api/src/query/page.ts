// One page of an entity's records for a checked, bound filter (design.md §2, steps 5–6).
//
// The order is the requested sort, then the record's name, then its id, so it is total and
// pages never skip or repeat a row (design.md §3). Paging is by keyset: the next page starts
// after the last row's sort values, which the cursor carries. Unknown values sort last in
// either direction.

import type { BoundFilter, CellValue, Page, Sort } from "@app/shared";
import { join, type OrgDb, raw, type Sql, sql } from "../db/index.ts";
import { type ColumnDef, type EntityDef, entities, lookup } from "../registry/index.ts";
import type { Cursors } from "./cursor.ts";
import { compileWhere, newScope, rowConditions } from "./where.ts";

export const PAGE_SIZE = 50;

/** The last row's value for each order key: where the next page starts. */
export type SortKeys = unknown[];

type OrderKey = { value: Sql; direction: Sort["direction"] };

/** The page after `after`, or the first, with a cursor for the next page unless it's the last. */
export async function readPage(
  db: OrgDb,
  orgId: string,
  filter: BoundFilter,
  cursors: Cursors,
  after?: SortKeys,
): Promise<Page> {
  const entity = entities[filter.entity];
  const scope = newScope(orgId);
  const root = scope.alias();
  const order = orderKeys(entity, filter.sort ?? [], root);
  const conditions = [
    ...rowConditions(entity, root, scope),
    ...(filter.where ? [compileWhere(filter.where, entity, root, scope)] : []),
    ...(after ? [afterKeys(order, after)] : []),
  ];
  const selected = [
    raw(`${root}.id AS id`),
    ...entity.columns.flatMap((column, i) => columnSelect(column, root, i)),
    ...order.map((key, i) => sql`${key.value} AS ${raw(`k${i}`)}`),
  ];
  const rows = await db.query<Record<string, unknown> & { id: string }>(sql`
    SELECT ${join(selected, ", ")}
    FROM ${raw(entity.from(root))}
    WHERE ${join(conditions, " AND ")}
    ORDER BY ${join(order.map(orderBy), ", ")}
    LIMIT ${PAGE_SIZE + 1}`);

  const page = rows.slice(0, PAGE_SIZE);
  const last = page.at(-1);
  const next = rows.length > PAGE_SIZE && last ? order.map((_, i) => last[`k${i}`]) : undefined;
  return {
    entity: filter.entity,
    columns: entity.columns.map(({ key, label, type }) => ({ key, label, type })),
    rows: page.map((row) => ({ id: row.id, values: cellsOf(entity, row) })),
    nextCursor: next ? cursors.sign(orgId, filter, next) : null,
  };
}

// ---- Order and keyset ---------------------------------------------------------------------

function orderKeys(entity: EntityDef, sort: Sort[], alias: string): OrderKey[] {
  const fieldKey = (name: string, direction: Sort["direction"]): OrderKey => {
    const field = lookup(entity.fields, name);
    if (!field) throw new Error(`${entity.name} has no field ${name} to sort by`);
    return { value: raw(field.sql(alias)), direction };
  };
  const byName = sort.some(({ field }) => field === entity.nameField);
  return [
    ...sort.map(({ field, direction }) => fieldKey(field, direction)),
    ...(byName ? [] : [fieldKey(entity.nameField, "asc")]),
    { value: raw(`${alias}.id`), direction: "asc" },
  ];
}

function orderBy({ value, direction }: OrderKey): Sql {
  return sql`${value} ${raw(direction === "asc" ? "ASC" : "DESC")} NULLS LAST`;
}

/** Rows that come after the cursor's row: the first key whose value differs decides. */
function afterKeys(order: OrderKey[], keys: SortKeys): Sql {
  const [key, ...restOrder] = order;
  const [value, ...restKeys] = keys;
  if (!key) throw new Error("A cursor has more sort values than the order has keys");
  // Unknown values sort last, so nothing comes after one on this key.
  const later =
    value === null
      ? undefined
      : sql`(${key.value} ${raw(key.direction === "asc" ? ">" : "<")} ${value} OR ${key.value} IS NULL)`;
  if (restOrder.length === 0) return later ?? raw("false");
  const same = value === null ? sql`${key.value} IS NULL` : sql`${key.value} = ${value}`;
  const tie = sql`(${same} AND ${afterKeys(restOrder, restKeys)})`;
  return later ? sql`(${later} OR ${tie})` : tie;
}

// ---- Columns and cells --------------------------------------------------------------------

/** A column's value as v<i>, and for money in per-row currencies, its currency as c<i>. */
function columnSelect(column: ColumnDef, alias: string, i: number): Sql[] {
  if (column.type !== "money") return [raw(`${column.sql(alias)} AS v${i}`)];
  // Amounts show to the cent: sums converted at exchange rates carry more digits.
  const amount = raw(`round(${column.sql(alias)}, 2) AS v${i}`);
  if (typeof column.currency === "string") return [amount];
  return [amount, raw(`${column.currency(alias)} AS c${i}`)];
}

/** A row's cells keyed by column. Money carries its currency (docs/api.md, "Cell values"). */
function cellsOf(entity: EntityDef, row: Record<string, unknown>): Record<string, CellValue> {
  return Object.fromEntries(
    entity.columns.map((column, i) => {
      const value = (row[`v${i}`] ?? null) as CellValue;
      if (column.type !== "money" || value === null) return [column.key, value];
      const currency = typeof column.currency === "string" ? column.currency : String(row[`c${i}`]);
      return [column.key, { amount: String(value), currency }];
    }),
  );
}
