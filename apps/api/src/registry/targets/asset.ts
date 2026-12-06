import { COUNTRIES } from "../countries.ts";
import { column, columnOf, type EntityDef, field, metric } from "../types.ts";
import { ASSET_KINDS, SECTORS, STRATEGIES } from "../values.ts";

/** The asset's watch row, if the organization watches it (at most one per asset). */
const watch = (t: string) =>
  `FROM watches w WHERE w.organization_id = ${t}.organization_id AND w.asset_id = ${t}.id`;

const fields = {
  name: field({
    type: "text",
    label: "Name",
    description: "The asset's name. Refer to an asset by name through a mention.",
    sql: column("name"),
    nullable: false,
    sortable: true,
    filterable: false,
  }),
  kind: field({
    type: "enum",
    values: ASSET_KINDS,
    label: "Kind",
    description: '"Companies" is company, "properties" is property, loans are credit.',
    sql: column("kind"),
    nullable: false,
  }),
  strategy: field({
    type: "enum",
    values: STRATEGIES,
    label: "Strategy",
    description:
      'The kind of investing. "Real estate assets" is strategy real_estate, real-estate loans ' +
      'included; "properties" is kind property.',
    sql: column("strategy"),
    nullable: false,
  }),
  sector: field({
    type: "enum",
    values: SECTORS,
    label: "Sector",
    description: "industrials is for companies, industrial for properties.",
    sql: column("sector"),
    nullable: true,
  }),
  country: field({
    type: "enum",
    values: COUNTRIES,
    label: "Country",
    description: "ISO country code, such as US, GB, DE.",
    sql: column("country"),
    nullable: false,
  }),
  is_held: field({
    type: "boolean",
    label: "Held",
    description: "True when we currently hold it: our portfolio.",
    sql: (t) => `coalesce(${metric("is_held")(t)}, false)`,
    nullable: false,
    synonyms: ["we hold", "our portfolio", "currently held"],
  }),
  is_watched: field({
    type: "boolean",
    label: "Watched",
    description: "True when it is on our watchlist.",
    sql: (t) => `EXISTS (SELECT 1 ${watch(t)})`,
    nullable: false,
    synonyms: ["watchlist", "watching"],
  }),
  watched_since: field({
    type: "date",
    label: "Watched since",
    description: "When it was added to our watchlist.",
    sql: (t) => `(SELECT w.since_date ${watch(t)})`,
    nullable: true,
    sortable: true,
    synonyms: ["added to the watchlist"],
  }),
  first_investment_date: field({
    type: "date",
    label: "First invested",
    description: "Our earliest investment in it, exited holdings included.",
    sql: metric("first_investment_date"),
    nullable: true,
    sortable: true,
    synonyms: ["first invested"],
  }),
  latest_mark_date: field({
    type: "date",
    label: "Last valued",
    description: "The latest valuation of our current holdings. Empty when never valued.",
    sql: metric("latest_mark_date"),
    nullable: true,
    sortable: true,
    synonyms: ["last valued", "latest valuation", "marked"],
  }),
  cost: field({
    type: "money",
    label: "Cost (USD)",
    description: "What our current holdings cost, in US dollars.",
    sql: metric("cost_usd"),
    // Summed across holdings in US dollars (data-model.md §5.3).
    currency: "USD",
    nullable: true,
    sortable: true,
  }),
  latest_value: field({
    type: "money",
    label: "Value (USD)",
    description: "The latest value of our current holdings, in US dollars.",
    sql: metric("latest_value_usd"),
    // Summed across holdings in US dollars (data-model.md §5.3).
    currency: "USD",
    nullable: true,
    sortable: true,
  }),
  multiple_of_cost: field({
    type: "number",
    label: "Multiple of cost",
    description:
      "Latest value divided by cost, across our current holdings. Below 1 is below cost.",
    sql: metric("multiple_of_cost"),
    nullable: true,
    sortable: true,
    synonyms: ["multiple", "MOIC"],
  }),
};

export const asset: EntityDef = {
  name: "asset",
  label: "Asset",
  pluralLabel: "Assets",
  description: "What is valued or financed: a company, a property, or a credit exposure.",
  from: (t) =>
    `assets ${t} LEFT JOIN asset_metrics ${t}_m ` +
    `ON ${t}_m.organization_id = ${t}.organization_id AND ${t}_m.asset_id = ${t}.id`,
  nameField: "name",
  fields,
  relations: {
    holdings: {
      target: "holding",
      label: "Current holdings",
      description: "Our vehicles' current holdings of the asset.",
      on: (asset, holding) => `${holding}.asset_id = ${asset}.id AND ${holding}.exit_date IS NULL`,
    },
    all_holdings: {
      target: "holding",
      label: "Past or current holdings",
      description: "Our vehicles' holdings of the asset, exited ones included.",
      on: (asset, holding) => `${holding}.asset_id = ${asset}.id`,
    },
    people: {
      target: "relationship",
      label: "People",
      description: "People tied to the asset: founders and board members.",
      on: (asset, relationship) => `${relationship}.asset_id = ${asset}.id`,
    },
  },
  vocabulary: [
    {
      phrases: ["valued below cost", "below cost"],
      means: { field: "multiple_of_cost", op: "lt", value: 1 },
    },
    {
      phrases: ["our portfolio", "we hold", "we currently hold", "currently held"],
      means: { field: "is_held", op: "eq", value: true },
    },
  ],
  columns: [
    columnOf(fields, "name"),
    columnOf(fields, "kind"),
    columnOf(fields, "strategy"),
    columnOf(fields, "sector"),
    columnOf(fields, "country"),
    {
      key: "issuer",
      label: "Issuer",
      type: "text",
      sql: (t) =>
        `(SELECT i.name FROM legal_entities i ` +
        `WHERE i.organization_id = ${t}.organization_id AND i.id = ${t}.issuer_legal_entity_id)`,
    },
    columnOf(fields, "is_held"),
    columnOf(fields, "first_investment_date"),
    columnOf(fields, "latest_mark_date"),
    columnOf(fields, "cost"),
    columnOf(fields, "latest_value"),
    {
      // Shown to two decimals, as a multiple usually is: the division carries twenty.
      ...columnOf(fields, "multiple_of_cost"),
      sql: (t) => `round(${metric("multiple_of_cost")(t)}, 2)`,
    },
  ],
};
