import { column, columnOf, type EntityDef, field } from "../types.ts";
import { LEGAL_FORMS } from "../values.ts";

const fields = {
  name: field({
    type: "text",
    label: "Name",
    description: "The vehicle's name. Refer to a vehicle by name through a mention.",
    sql: column("name"),
    nullable: false,
    sortable: true,
    filterable: false,
  }),
  legal_form: field({
    type: "enum",
    values: LEGAL_FORMS,
    label: "Legal form",
    description: '"Trusts" is trust, "LLCs" is limited_liability_company.',
    sql: column("legal_form"),
    nullable: false,
  }),
  jurisdiction: field({
    type: "text",
    label: "Jurisdiction",
    description: "Where it was formed, as a code: US-DE is Delaware, KY the Cayman Islands.",
    sql: column("jurisdiction"),
    nullable: false,
  }),
  formation_date: field({
    type: "date",
    label: "Formed",
    description: "When it was formed.",
    sql: column("formation_date"),
    nullable: true,
    sortable: true,
    synonyms: ["formed"],
  }),
};

export const vehicle: EntityDef = {
  name: "vehicle",
  label: "Vehicle",
  pluralLabel: "Vehicles",
  description:
    "One of our own legal entities that we invest through: an LLC, a trust, a partnership.",
  from: (t) => `legal_entities ${t}`,
  rowCondition: (t) => `${t}.is_vehicle`,
  nameField: "name",
  fields,
  relations: {
    holdings: {
      target: "holding",
      label: "Current holdings",
      description: "What the vehicle holds now.",
      on: (vehicle, holding) =>
        `${holding}.vehicle_id = ${vehicle}.id AND ${holding}.exit_date IS NULL`,
    },
    all_holdings: {
      target: "holding",
      label: "Past or current holdings",
      description: "What the vehicle holds or has held, exited holdings included.",
      on: (vehicle, holding) => `${holding}.vehicle_id = ${vehicle}.id`,
    },
  },
  vocabulary: [],
  columns: [
    columnOf(fields, "name"),
    columnOf(fields, "legal_form"),
    columnOf(fields, "jurisdiction"),
    columnOf(fields, "formation_date"),
  ],
};
