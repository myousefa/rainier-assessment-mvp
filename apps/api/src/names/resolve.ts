// Finding the record a typed name means, among the caller's organization's records only
// (design.md §5, data-model.md §5.4). In order, the first step that finds anything decides:
//   1. the exact name, ignoring case, spaces, and punctuation ("Alder Quarry L.P." is the LP);
//   2. the same name also ignoring a legal-form word;
//   3. a prefix of whole words: "Kestrel Growth Fund I" never finds "… Fund IV".
// One record is a match; several are ambiguous. When none of the three finds anything, the
// closest names by trigram similarity are offered as suggestions. Steps 1–3 use each table's
// name index; suggestions scan the organization's names, so they run only after a miss.

import type { Candidate, Entity } from "@app/shared";
import { join, type OrgDb, raw, type Sql, sql } from "../db/index.ts";
import { entities, lookup } from "../registry/index.ts";

export type FoundRecord = { id: string; type: Entity; name: string };

export type NameResolution =
  | {
      found: true;
      record: FoundRecord;
      /** Other records the looser steps found, shown so the user can see what else was near. */
      alternatives: { id: string; name: string }[];
    }
  | { found: false; problem: "ambiguous" | "not_found"; candidates: Candidate[] };

/** The most records one step returns: enough to show that a name is ambiguous, and how. */
const MAX_MATCHES = 10;
const MAX_SUGGESTIONS = 3;

/** The columns that tell same-name records apart in "which did you mean?". */
const DETAIL_COLUMNS: Record<Entity, string[]> = {
  fund: ["strategy", "vintage_year", "manager"],
  asset: ["kind", "sector", "country"],
  firm: ["kind", "hq_city", "hq_country"],
  vehicle: ["legal_form", "jurisdiction"],
  person: ["city", "country"],
};

export async function resolveName(db: OrgDb, text: string, type: Entity): Promise<NameResolution> {
  const names = namedRows(type, db.orgId);
  // Step 1 compares only the rows step 2's index lookup found, so the index still narrows first.
  const sameName = await db.query<{ id: string; exact: boolean }>(sql`
    SELECT n.id, bool_or(${compact(sql`n.name`)} = ${compact(sql`${text}`)}) AS exact
    FROM (${names}) n
    WHERE n.name_norm = normalize_name(${text})
    GROUP BY n.id ORDER BY n.id LIMIT ${MAX_MATCHES}`);
  // The ranges are the index-friendly form of LIKE 'prefix %'. The parentheses are needed:
  // ~>=~ and ~<~ bind as tightly as ||.
  const prefixed = await db.query<{ id: string }>(sql`
    SELECT DISTINCT n.id
    FROM (${names}) n
    WHERE n.name_norm ~>=~ (normalize_name(${text}) || ' ')
      AND n.name_norm ~<~ (normalize_name(${text}) || ' ' || chr(1114111))
    ORDER BY n.id LIMIT ${MAX_MATCHES}`);

  const steps = [
    sameName.filter((row) => row.exact).map((row) => row.id),
    sameName.map((row) => row.id),
    prefixed.map((row) => row.id),
  ];
  const decided = steps.find((ids) => ids.length > 0);
  if (!decided) {
    const suggestions = await describe(db, type, await suggest(db, names, text));
    return { found: false, problem: "not_found", candidates: suggestions };
  }
  if (decided.length > 1) {
    const candidates = await describe(db, type, decided);
    return { found: false, problem: "ambiguous", candidates: candidates.sort(byNameAndDetail) };
  }

  const [id] = decided as [string];
  const near = [...new Set(steps.flat())].filter((other) => other !== id);
  const [record, ...alternatives] = await describe(db, type, [id, ...near]);
  if (!record) throw new Error(`The ${type} just found by name has no record`);
  return {
    found: true,
    record: { id: record.id, type, name: record.name },
    alternatives: alternatives.sort(byNameAndDetail).map(({ id, name }) => ({ id, name })),
  };
}

/** A name with case, spaces, and punctuation left out: "Alder Quarry, L.P." → "alderquarrylp". */
function compact(name: Sql): Sql {
  return sql`regexp_replace(lower(${name}), '[^[:alnum:]]+', '', 'g')`;
}

function byNameAndDetail(a: Candidate, b: Candidate): number {
  return a.name.localeCompare(b.name) || a.detail.localeCompare(b.detail);
}

/**
 * Every name a record of this type is found by, as rows of (id, name, name_norm) where id is
 * the record's. A fund is also found by its legal entities' names, and an asset by its
 * issuer's legal name ("Acme Robotics, Inc." finds Acme Robotics).
 */
function namedRows(type: Entity, orgId: string): Sql {
  switch (type) {
    case "firm":
      return sql`SELECT id, name, name_norm FROM firms WHERE organization_id = ${orgId}`;
    case "fund":
      return sql`
        SELECT id, name, name_norm FROM funds WHERE organization_id = ${orgId}
        UNION ALL
        SELECT fund_id, name, name_norm FROM legal_entities
        WHERE organization_id = ${orgId} AND fund_id IS NOT NULL`;
    case "asset":
      return sql`
        SELECT id, name, name_norm FROM assets WHERE organization_id = ${orgId}
        UNION ALL
        SELECT a.id, e.name, e.name_norm
        FROM legal_entities e
        JOIN assets a ON a.organization_id = e.organization_id AND a.issuer_legal_entity_id = e.id
        WHERE e.organization_id = ${orgId}`;
    case "vehicle":
      return sql`
        SELECT id, name, name_norm FROM legal_entities
        WHERE organization_id = ${orgId} AND is_vehicle`;
    case "person":
      return sql`SELECT id, full_name AS name, name_norm FROM people WHERE organization_id = ${orgId}`;
  }
}

/** The ids of the names closest to the text, best first. */
async function suggest(db: OrgDb, names: Sql, text: string): Promise<string[]> {
  const rows = await db.query<{ id: string }>(sql`
    SELECT n.id
    FROM (${names}) n
    WHERE n.name_norm % normalize_name(${text})
    GROUP BY n.id
    ORDER BY max(similarity(n.name_norm, normalize_name(${text}))) DESC, n.id
    LIMIT ${MAX_SUGGESTIONS}`);
  return rows.map((row) => row.id);
}

/** The records with their names and details, in the order of `ids`. */
async function describe(db: OrgDb, type: Entity, ids: string[]): Promise<Candidate[]> {
  if (ids.length === 0) return [];
  const entity = entities[type];
  const name = entity.fields[entity.nameField];
  if (!name) throw new Error(`${type} has no name field`);
  const details = DETAIL_COLUMNS[type].map((key) => {
    const column = entity.columns.find((candidate) => candidate.key === key);
    if (!column) throw new Error(`${type} has no column ${key} to describe a record with`);
    return column;
  });

  const rows = await db.query<Record<string, unknown> & { id: string; name: string }>(sql`
    SELECT t.id, ${raw(name.sql("t"))} AS name,
           ${join(
             details.map((column, i) => sql`${raw(column.sql("t"))} AS ${raw(`d${i}`)}`),
             ", ",
           )}
    FROM ${raw(entity.from("t"))}
    WHERE t.organization_id = ${db.orgId} AND t.id = ANY(${ids}::uuid[])`);

  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    const detail = details
      .map((column, i) => labelFor(type, column.key, row[`d${i}`]))
      .filter((text) => text !== undefined)
      .join(" · ");
    return [{ id, type, name: row.name, detail }];
  });
}

/** A detail as text: an enum value by its label, and nothing for an unknown value. */
function labelFor(type: Entity, key: string, value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const field = lookup(entities[type].fields, key);
  if (field?.type === "enum") {
    return field.values.find((option) => option.value === value)?.label ?? String(value);
  }
  return String(value);
}
