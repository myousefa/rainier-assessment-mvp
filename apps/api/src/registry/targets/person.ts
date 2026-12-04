import { COUNTRIES } from "../countries.ts";
import { column, columnOf, type EntityDef, field } from "../types.ts";

const fields = {
  full_name: field({
    type: "text",
    label: "Name",
    description: "The person's full name. Refer to a person by name through a mention.",
    sql: column("full_name"),
    nullable: false,
    sortable: true,
    filterable: false,
  }),
  city: field({
    type: "text",
    label: "City",
    description: "The city the person lives in, as written: Boston, São Paulo.",
    sql: column("city"),
    nullable: true,
    synonyms: ["based in", "lives in"],
  }),
  country: field({
    type: "enum",
    values: COUNTRIES,
    label: "Country",
    description: "ISO country code, such as US, GB, SG.",
    sql: column("country"),
    nullable: true,
  }),
};

export const person: EntityDef = {
  name: "person",
  label: "Person",
  pluralLabel: "People",
  description: "A person we track. Their roles come from relationships to assets and firms.",
  from: (t) => `people ${t}`,
  nameField: "full_name",
  fields,
  relations: {
    relationships: {
      target: "relationship",
      label: "Relationships",
      description: "The person's ties to assets (founded, board_member) and firms.",
      on: (person, relationship) => `${relationship}.person_id = ${person}.id`,
    },
  },
  vocabulary: [],
  columns: [columnOf(fields, "full_name"), columnOf(fields, "city"), columnOf(fields, "country")],
};
