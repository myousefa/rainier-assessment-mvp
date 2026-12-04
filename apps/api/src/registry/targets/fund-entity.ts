import { column, field, type TargetDef } from "../types.ts";
import { FUND_ENTITY_ROLES, LEGAL_FORMS } from "../values.ts";

export const fundEntity: TargetDef = {
  name: "fund_entity",
  label: "Fund legal entity",
  description: "One of a fund's legal entities.",
  from: (t) => `legal_entities ${t}`,
  fields: {
    role: field({
      type: "enum",
      values: FUND_ENTITY_ROLES,
      label: "Role",
      description: "The entity's role in the fund.",
      sql: column("fund_entity_role"),
      nullable: false,
    }),
    legal_form: field({
      type: "enum",
      values: LEGAL_FORMS,
      label: "Legal form",
      description: "The entity's legal form.",
      sql: column("legal_form"),
      nullable: false,
    }),
    jurisdiction: field({
      type: "text",
      label: "Jurisdiction",
      description: "Where it was formed, as a code: KY is the Cayman Islands, LU Luxembourg.",
      sql: column("jurisdiction"),
      nullable: false,
    }),
  },
  relations: {},
  vocabulary: [],
};
