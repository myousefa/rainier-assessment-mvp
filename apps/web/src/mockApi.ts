// Temporary: canned answers so the page can be built while the API is still in progress.
// On with VITE_USE_MOCK=1. It ignores the API key, and applies only a filter's simple top-level
// conditions: relations, or and not are skipped. AI search knows only the sentences in ANSWERS.
// Delete this file once the page runs against the API.
import type {
  BoundFilter,
  BoundValue,
  CellValue,
  ColumnInfo,
  Entity,
  EntityInfo,
  ErrorCode,
  FieldInfo,
  FieldType,
  MatchedName,
  Money,
  NameProblem,
  Op,
  Page,
  RecordRow,
  RelationInfo,
  SearchResponse,
  Unapplied,
  Where,
} from "@app/shared";
import { type Api, ApiError } from "./api.ts";
import { describeWhere, inSentence } from "./filterText.ts";
import { humanize } from "./format.ts";

/** Small, so "Load more" has something to do. */
const PAGE_SIZE = 2;
/** Long enough to see the loading states. */
const DELAY_MS = 400;

/** The operators per field type (design.md §3), as the API's catalog gives them. */
const OPS: Record<FieldType, Op[]> = {
  enum: ["eq", "in", "is_null", "is_not_null"],
  number: ["eq", "gt", "gte", "lt", "lte", "is_null", "is_not_null"],
  percent: ["eq", "gt", "gte", "lt", "lte", "is_null", "is_not_null"],
  // Mixed currencies can't be compared (design.md §8). See USD_MONEY.
  money: ["is_null", "is_not_null"],
  date: ["before", "after", "on_or_before", "on_or_after", "during", "is_null", "is_not_null"],
  boolean: ["eq"],
  text: ["eq", "in", "is_null", "is_not_null"],
  reference: ["eq", "in"],
};

/** Money fields in one fixed currency, which compare like numbers: an asset's cost is in USD. */
const USD_MONEY: ReadonlySet<string> = new Set(["cost"]);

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
      ["cost", "Cost (USD)", "money"],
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
  let searches = 0;
  return {
    me: () =>
      reply({
        organization: { id: "mock", name: "Mock organization" },
        referenceDate: "2026-11-01",
      }),
    catalog: () =>
      reply({ entities: (Object.keys(TABLES) as Entity[]).map((entity) => entityInfo(entity)) }),
    search: ({ sentence }) =>
      delay().then(() => {
        const known = Object.entries(ANSWERS).find(
          ([key]) => key.toLowerCase() === sentence.trim().toLowerCase(),
        );
        searches += 1;
        return (known?.[1] ?? unknownSentence)({ queryId: `mock-${searches}`, sentence });
      }),
    records: ({ filter, cursor }) =>
      reply({ interpretation: interpretation(filter), page: recordsPage(filter, cursor ?? null) }),
  };
}

function delay(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, DELAY_MS));
}

function reply<T>(value: T): Promise<T> {
  return delay().then(() => value);
}

/** Close to the API's wording: "Funds where net IRR ≥ 10%". */
function interpretation({ entity, where }: BoundFilter): string {
  const info = entityInfo(entity);
  if (!where) return `All ${inSentence(info.pluralLabel)}`;
  return `${info.pluralLabel} where ${inSentence(describeWhere(where, info))}`;
}

function recordsPage(filter: BoundFilter, cursor: string | null): Page {
  const { entity } = filter;
  const matching = TABLES[entity].rows
    .map((values, index) => recordRow(entity, index, values))
    .filter((row) => passes(row.values, filter.where));
  const start = cursor ? Number(cursor) : 0;
  const end = start + PAGE_SIZE;
  return {
    entity,
    columns: columns(entity),
    rows: matching.slice(start, end),
    nextCursor: end < matching.length ? String(end) : null,
  };
}

function field([name, label, type, values]: Spec): FieldInfo {
  return {
    name,
    label,
    type,
    ops: opsFor(name, type),
    values: values?.map((value) => ({ value, label: humanize(value) })),
    referenceTo: REFERENCES[name],
    sortable: type !== "boolean",
  };
}

/** A record's name takes none: names go through search (docs/api.md). */
function opsFor(name: string, type: FieldType): Op[] {
  if (name === "name") return [];
  if (type === "money") return USD_MONEY.has(name) ? OPS.number : OPS.money;
  return OPS[type];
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
  // Numbers, and money amounts (decimal strings), compare as numbers.
  const numeric = typeof expected === "number" || typeof cell === "object";
  const [a, b] = numeric ? [Number(actual), Number(expected)] : [String(actual), String(expected)];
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

// ---- AI search: canned answers, enough to show every status -----------------------------------

type Base = { queryId: string; sentence: string };
type Answer = (base: Base) => SearchResponse;

type Details = {
  interpretation: string;
  matchedNames?: MatchedName[];
  assumptions?: string[];
  unapplied?: Unapplied[];
};

const KESTREL = { id: "firm-1", type: "firm", name: "Kestrel Partners" } as const;
const ALDER_HOLDINGS = { id: "vehicle-0", type: "vehicle", name: "Alder Holdings LLC" } as const;

/** Rows came back. `pick` lists the rows to show when the mock can't evaluate the filter. */
function rows(
  status: "ok" | "partial",
  filter: BoundFilter,
  details: Details,
  pick?: number[],
): Answer {
  return (base) => ({
    ...base,
    status,
    filter,
    page: pick ? pickedPage(filter.entity, pick) : recordsPage(filter, null),
    interpretation: details.interpretation,
    matchedNames: details.matchedNames ?? [],
    assumptions: details.assumptions ?? [],
    unapplied: details.unapplied ?? [],
  });
}

function rejected(
  status: "uninterpretable" | "unsupported",
  message: string,
  problems: string[],
  unapplied: Unapplied[] = [],
): Answer {
  return (base) => ({ ...base, status, message, problems, unapplied });
}

function invalid(message: string, names: NameProblem[]): Answer {
  return (base) => ({ ...base, status: "invalid", message, names });
}

function failure(code: ErrorCode, message: string): Answer {
  return () => {
    throw new ApiError(code, message);
  };
}

function pickedPage(entity: Entity, positions: number[]): Page {
  const picked = positions.flatMap((index) => {
    const values = TABLES[entity].rows[index];
    return values ? [recordRow(entity, index, values)] : [];
  });
  return { entity, columns: columns(entity), rows: picked, nextCursor: null };
}

/** Matched ignoring case. */
const ANSWERS: Record<string, Answer> = {
  "Funds from Kestrel Partners with a net IRR of at least 15%": rows(
    "ok",
    {
      entity: "fund",
      where: {
        and: [
          { field: "manager", op: "eq", value: { record: KESTREL } },
          { field: "net_irr", op: "gte", value: 15 },
        ],
      },
    },
    {
      interpretation: "Funds managed by Kestrel Partners with a net IRR of at least 15%",
      matchedNames: [
        {
          text: "Kestrel Partners",
          record: KESTREL,
          alternatives: [{ id: "firm-9", name: "Kestrel Capital Partners" }],
        },
      ],
      assumptions: ["A fund with no reported net IRR is left out: unknown is not at least 15%."],
    },
  ),
  "Recently formed trusts": rows(
    "partial",
    { entity: "vehicle", where: { field: "legal_form", op: "eq", value: "trust" } },
    {
      interpretation: "Vehicles whose legal form is trust",
      unapplied: [{ text: "recently", reason: "vague" }],
    },
  ),
  "Assets we hold through Alder Holdings that have not been valued since March": rows(
    "ok",
    {
      entity: "asset",
      where: {
        relation: "holdings",
        quantifier: "exists",
        where: {
          and: [
            { field: "vehicle", op: "eq", value: { record: ALDER_HOLDINGS } },
            { field: "exit_date", op: "is_null" },
            { field: "latest_mark_date", op: "on_or_before", value: { date: "2026-03-31" } },
          ],
        },
      },
    },
    {
      interpretation:
        "Assets with a current holding through Alder Holdings LLC whose latest mark is on or before 31 Mar 2026",
      matchedNames: [
        {
          text: "Alder Holdings",
          record: ALDER_HOLDINGS,
          alternatives: [{ id: "vehicle-9", name: "Alder Holdings II LLC" }],
        },
      ],
      assumptions: [
        "“Not valued since March” means no valuation after 31 Mar 2026.",
        "“We hold” means holdings that haven't been exited.",
      ],
    },
    [1],
  ),
  "Firms that manage more than one buyout fund": rows(
    "ok",
    {
      entity: "firm",
      where: {
        relation: "managed_funds",
        quantifier: "count",
        count: { op: "gt", value: 1 },
        where: { field: "strategy", op: "eq", value: "buyout" },
      },
    },
    {
      interpretation: "Firms that manage more than 1 fund with strategy Buyout",
      assumptions: ["Closed funds count: a firm stays a fund's manager after it closes."],
    },
    [0],
  ),
  "Funds in Europe or with strong ESG": rejected(
    "unsupported",
    "Part of this sentence can't be applied, and it sits inside an “or”, so leaving it out could add or remove rows.",
    [],
    [{ text: "with strong ESG", reason: "no_matching_field" }],
  ),
  "Venture funds ranked by reputation": rejected(
    "unsupported",
    "This sentence asks for an order that can't be applied.",
    [],
    [{ text: "ranked by reputation", reason: "sort_or_limit" }],
  ),
  "Funds with a net IRR north of 15%": rejected(
    "uninterpretable",
    "AI search couldn't read this sentence.",
    ["“north of 15%” isn't a comparison AI search knows. Try “above 15%” or “at least 15%”."],
  ),
  "Companies founded by Dana Reyes": invalid(
    "A name matches more than one record, so no rows came back.",
    [
      {
        text: "Dana Reyes",
        problem: "ambiguous",
        candidates: [
          { id: "person-0", type: "person", name: "Dana Reyes", detail: "Boston, US" },
          { id: "person-1", type: "person", name: "Dana Reyes", detail: "New York, US" },
        ],
      },
    ],
  ),
  "Assets held by Kestrel Growth Fund I": invalid(
    "A name matches nothing in your library, so no rows came back.",
    [
      {
        text: "Kestrel Growth Fund I",
        problem: "not_found",
        candidates: [
          {
            id: "fund-0",
            type: "fund",
            name: "Kestrel Growth Fund III, L.P.",
            detail: "Growth · 2021",
          },
          {
            id: "fund-1",
            type: "fund",
            name: "Kestrel Growth Fund IV, L.P.",
            detail: "Growth · 2025",
          },
        ],
      },
    ],
  ),
  "Mock: bad request": failure("bad_request", "The sentence is empty or over 500 characters."),
  "Mock: model unavailable": failure("model_unavailable", "The model timed out."),
  "Mock: query timeout": failure("query_timeout", "The query ran longer than 3 seconds."),
};

const unknownSentence = rejected(
  "uninterpretable",
  "The mock answers only these sentences:",
  Object.keys(ANSWERS),
);
