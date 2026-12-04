// Temporary: canned answers so the page can be built while the API is still in progress.
// On with VITE_USE_MOCK=1. It ignores the API key and every filter condition except the entity.
// Delete this file once the page runs against the API.
import type { CellValue, ColumnInfo, Entity, EntityInfo, FieldType, RecordRow } from "@app/shared";
import type { Api } from "./api.ts";

/** Small, so "Load more" has something to do. */
const PAGE_SIZE = 2;
/** Long enough to see the loading states. */
const DELAY_MS = 400;

type MockTable = {
  label: string;
  pluralLabel: string;
  /** key, label, type, and the enum values for enum columns. */
  columns: [string, string, FieldType, string[]?][];
  rows: CellValue[][];
};

// biome-ignore format: one line per row and column reads as a table.
const TABLES: Record<Entity, MockTable> = {
  fund: {
    label: "Fund",
    pluralLabel: "Funds",
    columns: [
      ["name", "Name", "text"],
      ["manager", "Manager", "reference"],
      ["strategy", "Strategy", "enum", ["venture", "growth", "buyout", "real_estate"]],
      ["status", "Status", "enum", ["raising", "investing", "harvesting", "closed"]],
      ["vintage_year", "Vintage", "number"],
      ["target_size", "Target size", "money"],
      ["net_irr", "Net IRR", "percent"],
      ["net_irr_as_of", "Net IRR as of", "date"],
    ],
    rows: [
      ["Kestrel Growth Fund III, L.P.", "Kestrel Partners", "growth", "investing", 2021, "750000000.00", "18.40", "2026-09-30"],
      ["Kestrel Growth Fund IV, L.P.", "Kestrel Partners", "growth", "raising", 2025, "1200000000.00", null, null],
      ["Harborlight Buyout Fund II", "Harborlight Capital", "buyout", "harvesting", 2016, "475000000.00", "12.75", "2026-06-30"],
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
    ],
    rows: [
      ["Acme Robotics", "company", "US", true, "4000000.00", "1.04"],
      ["Lindenhof Residences", "property", "DE", true, "18750000.00", "0.92"],
      ["Quarry Labs", "company", "GB", false, "950000.00", null],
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
      const table = TABLES[entity];
      const start = cursor ? Number(cursor) : 0;
      const end = start + PAGE_SIZE;
      const rows = table.rows
        .slice(start, end)
        .map((values, i) => recordRow(entity, start + i, values));
      return reply({
        interpretation: `All ${table.pluralLabel.toLowerCase()}`,
        page: {
          entity,
          columns: columns(entity),
          rows,
          nextCursor: end < table.rows.length ? String(end) : null,
        },
      });
    },
  };
}

function reply<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), DELAY_MS));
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
    columns: columns(entity),
    // Mock fields only label the table's enum values; nothing filters or sorts on them yet.
    fields: specs.map(([name, fieldLabel, type, values]) => ({
      name,
      label: fieldLabel,
      type,
      ops: [],
      sortable: false,
      values: values?.map((value) => ({ value, label: sentenceCase(value) })),
    })),
  };
}

function recordRow(entity: Entity, index: number, values: CellValue[]): RecordRow {
  const keys = TABLES[entity].columns.map(([key]) => key);
  return {
    id: `${entity}-${index}`,
    values: Object.fromEntries(keys.map((key, i) => [key, values[i] ?? null])),
  };
}

function sentenceCase(value: string): string {
  const words = value.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
