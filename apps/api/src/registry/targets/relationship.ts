import { column, field, type TargetDef } from "../types.ts";
import { RELATIONSHIP_KINDS } from "../values.ts";

export const relationship: TargetDef = {
  name: "relationship",
  label: "Relationship",
  description: "A person's tie to an asset (founded, board_member) or a firm (works_at, advises).",
  from: (t) => `person_relationships ${t}`,
  fields: {
    kind: field({
      type: "enum",
      values: RELATIONSHIP_KINDS,
      label: "Kind",
      description: "founded and board_member tie to an asset; works_at and advises to a firm.",
      sql: column("kind"),
      nullable: false,
    }),
    person: field({
      type: "reference",
      referenceTo: "person",
      label: "Person",
      description: "The person.",
      sql: column("person_id"),
      nullable: false,
    }),
    asset: field({
      type: "reference",
      referenceTo: "asset",
      label: "Asset",
      description: "The asset, for founded and board_member.",
      sql: column("asset_id"),
      nullable: true,
    }),
    firm: field({
      type: "reference",
      referenceTo: "firm",
      label: "Firm",
      description: "The firm, for works_at and advises.",
      sql: column("firm_id"),
      nullable: true,
    }),
    title: field({
      type: "text",
      label: "Title",
      description: "The person's title, as written: Partner, Chief Financial Officer.",
      sql: column("title"),
      nullable: true,
    }),
    is_current: field({
      type: "boolean",
      label: "Current",
      description:
        'True while the relationship lasts. Present tense ("works at") is current; ' +
        'past tense ("has advised") is any time, so leave it out.',
      sql: (t) => `(${t}.end_year IS NULL)`,
      nullable: false,
      synonyms: ["currently"],
    }),
  },
  relations: {
    related_asset: {
      target: "asset",
      label: "The asset",
      description: "Conditions on the asset itself, such as its kind or whether we hold it.",
      on: (relationship, asset) => `${asset}.id = ${relationship}.asset_id`,
    },
  },
  vocabulary: [],
};
