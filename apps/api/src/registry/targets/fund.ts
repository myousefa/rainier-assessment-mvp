import { column, columnOf, type EntityDef, field } from "../types.ts";
import { FUND_STATUSES, GEOGRAPHIES, STRATEGIES } from "../values.ts";

const fields = {
  name: field({
    type: "text",
    label: "Name",
    description: "The fund's name. Refer to a fund by name through a mention.",
    sql: column("name"),
    nullable: false,
    sortable: true,
    filterable: false,
  }),
  strategy: field({
    type: "enum",
    values: STRATEGIES,
    label: "Strategy",
    description: 'The kind of investing. "Real estate" is real_estate.',
    sql: column("strategy"),
    nullable: false,
  }),
  geography: field({
    type: "enum",
    values: GEOGRAPHIES,
    label: "Geography",
    description: "The fund's stated mandate. A global fund is global, not europe or north_america.",
    sql: column("geography"),
    nullable: true,
  }),
  status: field({
    type: "enum",
    values: FUND_STATUSES,
    label: "Status",
    description: '"Raising capital" is raising.',
    sql: column("status"),
    nullable: true,
  }),
  vintage_year: field({
    type: "number",
    year: true,
    label: "Vintage",
    description: "The year the fund started investing.",
    sql: column("vintage_year"),
    nullable: true,
    sortable: true,
    synonyms: ["vintage"],
  }),
  target_size: field({
    type: "money",
    label: "Target size",
    description: "The fund's target size, in its own currency.",
    sql: column("target_size"),
    currency: column("currency"),
    nullable: true,
    synonyms: ["fund size"],
  }),
  net_irr: field({
    type: "percent",
    label: "Net IRR",
    description: "Net IRR reported by the manager, in percent: 15 means 15%.",
    sql: column("net_irr"),
    nullable: true,
    sortable: true,
    synonyms: ["IRR", "returns"],
  }),
  net_irr_as_of: field({
    type: "date",
    label: "Net IRR as of",
    description: "When the manager last reported the net IRR.",
    sql: column("net_irr_as_of"),
    nullable: true,
    sortable: true,
    synonyms: ["IRR updated", "IRR reported"],
  }),
  manager: field({
    type: "reference",
    referenceTo: "firm",
    label: "Manager",
    description: "The firm that manages the fund.",
    sql: column("manager_firm_id"),
    nullable: false,
    synonyms: ["managed by", "from"],
  }),
};

export const fund: EntityDef = {
  name: "fund",
  label: "Fund",
  pluralLabel: "Funds",
  description: "An investment product managed by one outside firm.",
  from: (t) => `funds ${t}`,
  nameField: "name",
  fields,
  relations: {
    entities: {
      target: "fund_entity",
      label: "Legal entities",
      description: "The fund's legal entities: primary, feeder, parallel, blocker, co-invest.",
      on: (fund, entity) => `${entity}.fund_id = ${fund}.id`,
    },
    our_commitments: {
      target: "holding",
      label: "Our commitments",
      description:
        "Our vehicles' commitments to any of the fund's legal entities, exited ones included.",
      on: (fund, holding) =>
        `${holding}.fund_entity_id IN (SELECT e.id FROM legal_entities e ` +
        `WHERE e.organization_id = ${fund}.organization_id AND e.fund_id = ${fund}.id)`,
    },
  },
  vocabulary: [
    {
      phrases: ["our portfolio", "we hold", "we are invested in", "we have committed to"],
      means: {
        relation: "our_commitments",
        quantifier: "exists",
        where: { field: "exit_date", op: "is_null" },
      },
    },
  ],
  columns: [
    columnOf(fields, "name"),
    {
      // The manager field holds an id; the column shows the firm's name.
      key: "manager",
      label: "Manager",
      type: "reference",
      sql: (t) =>
        `(SELECT m.name FROM firms m ` +
        `WHERE m.organization_id = ${t}.organization_id AND m.id = ${t}.manager_firm_id)`,
    },
    columnOf(fields, "strategy"),
    columnOf(fields, "geography"),
    columnOf(fields, "status"),
    columnOf(fields, "vintage_year"),
    columnOf(fields, "net_irr"),
    columnOf(fields, "net_irr_as_of"),
    columnOf(fields, "target_size"),
  ],
};
