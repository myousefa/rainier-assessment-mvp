// Temporary: canned answers so the page can be built while the API is still in progress.
// On with VITE_USE_MOCK=1. It ignores the API key, and applies only a filter's simple top-level
// conditions: relations, or and not are skipped. Delete this file once the page runs against the API.
import type {
  BoundValue,
  CellValue,
  ColumnInfo,
  Entity,
  EntityInfo,
  FieldInfo,
  FieldType,
  Money,
  Op,
  RecordRow,
  RelationInfo,
  Where,
} from "@app/shared";
import type { Api } from "./api.ts";
import { humanize } from "./format.ts";

/** Small, so "Load more" has something to do. */
const PAGE_SIZE = 2;
/** Long enough to see the loading states. */
const DELAY_MS = 400;

/** The operators per field type (design.md §3). Money and text aren't filterable in the MVP. */
const OPS: Record<FieldType, Op[]> = {
  enum: ["eq", "in", "is_null", "is_not_null"],
  number: ["eq", "gt", "gte", "lt", "lte", "is_null", "is_not_null"],
  percent: ["eq", "gt", "gte", "lt", "lte", "is_null", "is_not_null"],
  money: [],
  date: ["before", "after", "on_or_before", "on_or_after", "during", "is_null", "is_not_null"],
  boolean: ["eq"],
  text: [],
  reference: ["eq", "in"],
};

/** The record type each reference field points at. */
const REFERENCES: Record<string, Entity> = { manager: "firm", vehicle: "vehicle" };

/** name, label, type, and the values of an enum field. */
type Spec = [string, string, FieldType, string[]?];

type MockTable = { label: string; pluralLabel: string; columns: Spec[]; rows: CellValue[][] };

const usd = (amount: string): Money => ({ amount, currency: "USD" });
const eur = (amount: string): Money => ({ amount, currency: "EUR" });

const FUND_STRATEGIES = ["venture", "growth", "buyout", "real_estate"];

// biome-ignore format: one line per row and column reads as a table.
const TABLES: Record<Entity, MockTable> = {
  fund: {
    label: "Fund",
    pluralLabel: "Funds",
    columns: [
      ["name", "Name", "text"],
      ["manager", "Manager", "reference"],
      ["strategy", "Strategy", "enum", FUND_STRATEGIES],
      ["status", "Status", "enum", ["raising", "investing", "harvesting", "closed"]],
      ["vintage_year", "Vintage", "number"],
      ["target_size", "Target size", "money"],
      ["net_irr", "Net IRR", "percent"],
      ["net_irr_as_of", "Net IRR as of", "date"],
    ],
    rows: [
      ["Kestrel Growth Fund III, L.P.", "Kestrel Partners", "growth", "investing", 2021, usd("750000000.00"), "18.40", "2026-09-30"],
      ["Kestrel Growth Fund IV, L.P.", "Kestrel Partners", "growth", "raising", 2025, usd("1200000000.00"), null, null],
      ["Harborlight Buyout Fund II", "Harborlight Capital", "buyout", "harvesting", 2016, eur("475000000.00"), "12.75", "2026-06-30"],
    ],
  },
  asset: {
    label: "Asset",
    pluralLabel: "Assets",
    columns: [
      ["name", "Name", "text"],
      ["kind", "Kind", "enum", ["company", "property", "credit"]],
      ["country", "Country", "text"],
      ["is_held", "Held", "boolean"],
      ["cost", "Cost", "money"],
      ["multiple_of_cost", "Multiple of cost", "number"],
      ["latest_mark_date", "Latest mark", "date"],
    ],
    rows: [
      ["Acme Robotics", "company", "US", true, usd("4000000.00"), "1.04", "2026-06-30"],
      ["Lindenhof Residences", "property", "DE", true, usd("18750000.00"), "0.92", "2026-03-31"],
      ["Quarry Labs", "company", "GB", false, usd("950000.00"), null, null],
    ],
  },
  firm: {
    label: "Firm",
    pluralLabel: "Firms",
    columns: [
      ["name", "Name", "text"],
      ["kind", "Kind", "enum", ["manager", "service_provider"]],
      ["hq_city", "HQ city", "text"],
      ["founded_year", "Founded", "number"],
    ],
    rows: [
      ["Harborlight Capital", "manager", "London", 1998],
      ["Kestrel Partners", "manager", "San Francisco", 2004],
      ["Northgate Fund Services", "service_provider", "Denver", null],
    ],
  },
  vehicle: {
    label: "Vehicle",
    pluralLabel: "Vehicles",
    columns: [
      ["name", "Name", "text"],
      ["legal_form", "Legal form", "enum", ["limited_liability_company", "limited_partnership", "trust"]],
      ["jurisdiction", "Jurisdiction", "text"],
      ["formation_date", "Formed", "date"],
    ],
    rows: [
      ["Alder Holdings LLC", "limited_liability_company", "US-DE", "2009-03-12"],
      ["Alder Quarry LP", "limited_partnership", "KY", null],
      ["Alder Quarry Trust", "trust", "US-DE", "2014-07-01"],
    ],
  },
  person: {
    label: "Person",
    pluralLabel: "People",
    columns: [
      ["full_name", "Name", "text"],
      ["city", "City", "text"],
      ["country", "Country", "text"],
    ],
    rows: [
      ["Dana Reyes", "Boston", "US"],
      ["Dana Reyes", "New York", "US"],
      ["Priya Natarajan", "Denver", "US"],
    ],
  },
};

// biome-ignore format: one line per field reads as a table.
const RELATIONS: Partial<Record<Entity, RelationInfo[]>> = {
  asset: [
    relation("holdings", "Holdings", [
      ["vehicle", "Vehicle", "reference"],
      ["first_investment_date", "First investment", "date"],
      ["exit_date", "Exit date", "date"],
      ["latest_mark_date", "Latest mark", "date"],
    ]),
  ],
  firm: [
    relation("managed_funds", "Managed funds", [
      ["strategy", "Strategy", "enum", FUND_STRATEGIES],
      ["vintage_year", "Vintage", "number"],
    ]),
  ],
};

export function createMockApi(): Api {
  return {
    me: () =>
      reply({
        organization: { id: "mock", name: "Mock organization" },
        referenceDate: "2026-11-01",
      }),
    catalog: () =>
      reply({ entities: (Object.keys(TABLES) as Entity[]).map((entity) => entityInfo(entity)) }),
    search: ({ sentence }) =>
      reply({
        queryId: "mock",
        sentence,
        status: "uninterpretable",
        message: "AI search is not available in the mock.",
        problems: [],
        unapplied: [],
      }),
    records: ({ filter, cursor }) => {
      const { entity } = filter;
      const matching = TABLES[entity].rows
        .map((values, index) => recordRow(entity, index, values))
        .filter((row) => passes(row.values, filter.where));
      const start = cursor ? Number(cursor) : 0;
      const end = start + PAGE_SIZE;
      return reply({
        interpretation: "Mock records",
        page: {
          entity,
          columns: columns(entity),
          rows: matching.slice(start, end),
          nextCursor: end < matching.length ? String(end) : null,
        },
      });
    },
  };
}

function reply<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), DELAY_MS));
}

function field([name, label, type, values]: Spec): FieldInfo {
  return {
    name,
    label,
    type,
    ops: OPS[type],
    values: values?.map((value) => ({ value, label: humanize(value) })),
    referenceTo: REFERENCES[name],
    sortable: type !== "boolean",
  };
}

function relation(name: string, label: string, specs: Spec[]): RelationInfo {
  return { name, label, fields: specs.map(field), relations: [] };
}

function columns(entity: Entity): ColumnInfo[] {
  return TABLES[entity].columns.map(([key, label, type]) => ({ key, label, type }));
}

function entityInfo(entity: Entity): EntityInfo {
  const { label, pluralLabel, columns: specs } = TABLES[entity];
  return {
    entity,
    label,
    pluralLabel,
    fields: specs.map(field),
    relations: RELATIONS[entity] ?? [],
    columns: columns(entity),
  };
}

function recordRow(entity: Entity, index: number, values: CellValue[]): RecordRow {
  const keys = TABLES[entity].columns.map(([key]) => key);
  return {
    id: `${entity}-${index}`,
    values: Object.fromEntries(keys.map((key, i) => [key, values[i] ?? null])),
  };
}

function passes(values: Record<string, CellValue>, where: Where<BoundValue> | undefined): boolean {
  if (!where) return true;
  if ("and" in where) return where.and.every((part) => passes(values, part));
  if (!("field" in where)) return true;
  return holds(values[where.field], where.op, where.value);
}

function holds(cell: CellValue | undefined, op: Op, value: BoundValue | undefined): boolean {
  const empty = cell === null || cell === undefined;
  if (op === "is_null" || op === "is_not_null") return empty === (op === "is_null");
  if (empty || value === undefined) return false;
  const actual = typeof cell === "object" ? cell.amount : cell;
  const plain = (item: BoundValue): unknown => {
    if (typeof item !== "object" || Array.isArray(item)) return item;
    if ("record" in item) return item.record.name;
    return "date" in item ? item.date : null;
  };
  if (Array.isArray(value)) return value.map(plain).includes(actual);
  if (typeof value === "object" && "range" in value) {
    const { from, to } = value.range;
    return (!from || String(actual) >= from) && (!to || String(actual) < to);
  }
  const expected = plain(value);
  const [a, b] =
    typeof expected === "number" ? [Number(actual), expected] : [String(actual), String(expected)];
  switch (op) {
    case "eq":
      return a === b;
    case "gt":
    case "after":
      return a > b;
    case "gte":
    case "on_or_after":
      return a >= b;
    case "lt":
    case "before":
      return a < b;
    case "lte":
    case "on_or_before":
      return a <= b;
    default:
      return false;
  }
}
