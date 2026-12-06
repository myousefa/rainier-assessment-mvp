import { describe, expect, test } from "bun:test";
import { catalog } from "../src/registry/catalog.ts";
import { entities } from "../src/registry/index.ts";

const { entities: infos } = catalog();

describe("the catalog", () => {
  test("lists relations with the related record's fields, empty at the nesting limit", () => {
    const person = infos.find((info) => info.entity === "person");
    const relationships = person?.relations.find((r) => r.name === "relationships");
    const relatedAsset = relationships?.relations.find((r) => r.name === "related_asset");

    expect(relationships?.fields.map((f) => f.name)).toContain("is_current");
    expect(relatedAsset?.fields.map((f) => f.name)).toContain("kind");
    expect(relatedAsset?.relations).toEqual([]);
  });

  test("compares money only in USD: an asset's cost and value, never a fund's size", () => {
    const fieldOf = (entity: string, field: string) =>
      infos.find((info) => info.entity === entity)?.fields.find((f) => f.name === field);
    const opsOf = (entity: string, field: string) => fieldOf(entity, field)?.ops;
    expect(opsOf("asset", "cost")).toEqual([
      "eq",
      "gt",
      "gte",
      "lt",
      "lte",
      "is_null",
      "is_not_null",
    ]);
    expect(opsOf("asset", "latest_value")).toEqual(opsOf("asset", "cost"));
    expect(opsOf("fund", "target_size")).toEqual(["is_null", "is_not_null"]);

    expect(fieldOf("asset", "cost")?.currency).toBe("USD");
    expect(fieldOf("asset", "latest_value")?.currency).toBe("USD");
    expect(fieldOf("fund", "target_size")).not.toHaveProperty("currency");
  });

  test("puts the name column first and keys a field's column by the field's name", () => {
    for (const info of infos) {
      expect(info.columns[0]?.key).toBe(entities[info.entity].nameField);
      for (const column of info.columns) {
        const field = info.fields.find((f) => f.name === column.key);
        if (field) expect(column.type).toBe(field.type);
      }
    }
  });
});
