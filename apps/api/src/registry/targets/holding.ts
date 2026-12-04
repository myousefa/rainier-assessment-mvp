import { column, field, metric, type TargetDef } from "../types.ts";
import { INSTRUMENTS } from "../values.ts";

export const holding: TargetDef = {
  name: "holding",
  label: "Holding",
  description: "One vehicle's holding of an asset, or its commitment to a fund.",
  from: (t) =>
    `holdings ${t} JOIN holding_metrics ${t}_m ` +
    `ON ${t}_m.organization_id = ${t}.organization_id AND ${t}_m.holding_id = ${t}.id`,
  fields: {
    vehicle: field({
      type: "reference",
      referenceTo: "vehicle",
      label: "Vehicle",
      description: "Our vehicle that holds it: held through.",
      sql: column("vehicle_id"),
      nullable: false,
      synonyms: ["through"],
    }),
    asset: field({
      type: "reference",
      referenceTo: "asset",
      label: "Asset",
      description: "The asset held. Empty for a fund commitment.",
      sql: column("asset_id"),
      nullable: true,
    }),
    fund: field({
      type: "reference",
      referenceTo: "fund",
      label: "Fund",
      description: "The fund committed to, through any of its legal entities. Empty for an asset.",
      sql: (t) =>
        `(SELECT e.fund_id FROM legal_entities e ` +
        `WHERE e.organization_id = ${t}.organization_id AND e.id = ${t}.fund_entity_id)`,
      nullable: true,
    }),
    instrument: field({
      type: "enum",
      values: INSTRUMENTS,
      label: "Instrument",
      description: "What is held: shares, a note, debt, an LP interest.",
      sql: column("instrument"),
      nullable: false,
    }),
    first_investment_date: field({
      type: "date",
      label: "Invested",
      description: "When this holding was first invested.",
      sql: column("first_investment_date"),
      nullable: false,
    }),
    exit_date: field({
      type: "date",
      label: "Exited",
      description: "When it was exited. Empty while still held.",
      sql: column("exit_date"),
      nullable: true,
    }),
    cost: field({
      type: "money",
      label: "Cost",
      description: "What an asset holding cost, in the holding's currency.",
      sql: column("cost_amount"),
      currency: column("currency"),
      nullable: true,
    }),
    commitment: field({
      type: "money",
      label: "Commitment",
      description: "What was committed to a fund, in the holding's currency.",
      sql: column("commitment_amount"),
      currency: column("currency"),
      nullable: true,
    }),
    latest_mark_date: field({
      type: "date",
      label: "Last valued",
      description: "The holding's latest valuation. Empty when never valued.",
      sql: metric("latest_mark_date"),
      nullable: true,
      synonyms: ["last valued", "valued", "marked"],
    }),
    multiple_of_cost: field({
      type: "number",
      label: "Multiple of cost",
      description: "Latest value divided by cost. Below 1 is below cost.",
      sql: metric("multiple_of_cost"),
      nullable: true,
      synonyms: ["multiple", "MOIC"],
    }),
  },
  relations: {},
  vocabulary: [
    {
      phrases: ["valued below cost", "below cost"],
      means: { field: "multiple_of_cost", op: "lt", value: 1 },
    },
  ],
};
