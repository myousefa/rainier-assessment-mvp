import { COUNTRIES } from "../countries.ts";
import { column, columnOf, type EntityDef, field } from "../types.ts";
import { FIRM_KINDS } from "../values.ts";

const fields = {
  name: field({
    type: "text",
    label: "Name",
    description: "The firm's name. Refer to a firm by name through a mention.",
    sql: column("name"),
    nullable: false,
    sortable: true,
    filterable: false,
  }),
  kind: field({
    type: "enum",
    values: FIRM_KINDS,
    label: "Kind",
    description: "What the firm does.",
    sql: column("kind"),
    nullable: false,
  }),
  hq_city: field({
    type: "text",
    label: "HQ city",
    description: "The city of the firm's headquarters, as written: New York, London.",
    sql: column("headquarters_city"),
    nullable: true,
    synonyms: ["headquartered in", "based in"],
  }),
  hq_country: field({
    type: "enum",
    values: COUNTRIES,
    label: "HQ country",
    description: "ISO country code of the firm's headquarters, such as US, GB, CH.",
    sql: column("headquarters_country"),
    nullable: true,
  }),
  founded_year: field({
    type: "number",
    year: true,
    label: "Founded",
    description: "The year the firm was founded.",
    sql: column("founded_year"),
    nullable: true,
    sortable: true,
  }),
};

export const firm: EntityDef = {
  name: "firm",
  label: "Firm",
  pluralLabel: "Firms",
  description: "A business that sponsors, manages, or advises: fund managers, service providers.",
  from: (t) => `firms ${t}`,
  nameField: "name",
  fields,
  relations: {
    managed_funds: {
      target: "fund",
      label: "Managed funds",
      description: "Funds the firm manages, closed ones included.",
      on: (firm, fund) => `${fund}.manager_firm_id = ${firm}.id`,
    },
    people: {
      target: "relationship",
      label: "People",
      description: "People tied to the firm: who works at it or advises it.",
      on: (firm, relationship) => `${relationship}.firm_id = ${firm}.id`,
    },
  },
  vocabulary: [],
  columns: [
    columnOf(fields, "name"),
    columnOf(fields, "kind"),
    columnOf(fields, "hq_city"),
    columnOf(fields, "hq_country"),
    columnOf(fields, "founded_year"),
  ],
};
