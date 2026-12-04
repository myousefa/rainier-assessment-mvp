import { describe, expect, test } from "bun:test";
import { parseFilterDraft } from "../src/filter/parse.ts";
import { wireDraftJsonSchema, wireDraftSchema } from "../src/filter/schema.ts";
import { toWire } from "../src/filter/wire.ts";
import { BRIEF_SENTENCES, WORKED_EXAMPLES } from "../src/model/recordings.ts";

type Node = Record<string, unknown>;

const condition = { field: "status", op: "eq", value: "raising" };
const nested = (levels: number): unknown =>
  levels === 0 ? condition : { and: [nested(levels - 1)] };
const draft = (where: unknown) => ({ entity: "fund", where, mentions: [], unapplied: [] });

describe("size limits", () => {
  test("allows 3 levels of and/or/not and rejects a 4th", () => {
    expect(parseFilterDraft(draft(nested(3))).ok).toBe(true);
    expect(parseFilterDraft(draft(nested(4)))).toEqual({
      ok: false,
      errors: [
        {
          code: "limit",
          path: "where.and[0].and[0].and[0]",
          message: "and/or/not nested more than 3 levels deep",
        },
      ],
    });
  });
});

describe("the model's JSON Schema", () => {
  test("holds every recorded draft, written with groups", () => {
    for (const { draft } of [...WORKED_EXAMPLES, ...BRIEF_SENTENCES]) {
      expect(wireDraftSchema.safeParse(toWire(draft)).success).toBe(true);
    }
  });

  // Structured outputs: no recursion, no numeric or length constraints, closed objects,
  // and a budget of 24 optional and 16 union-typed properties (each $def counted once).
  test("stays within what the provider accepts", () => {
    const unsupported = [
      "oneOf",
      "minimum",
      "maximum",
      "multipleOf",
      "minLength",
      "maxLength",
      "maxItems",
    ];
    let optional = 0;
    let unions = 0;
    const refs = new Map<string, Set<string>>();

    const visit = (node: Node, def: string): void => {
      for (const key of unsupported) expect(node).not.toHaveProperty(key);
      if (node.minItems !== undefined) expect([0, 1]).toContain(node.minItems as number);
      if (node.anyOf || Array.isArray(node.type)) unions++;
      if (typeof node.$ref === "string") refs.get(def)?.add(node.$ref.replace("#/$defs/", ""));
      if (node.type === "object") {
        expect(node.additionalProperties).toBe(false);
        const required = (node.required ?? []) as string[];
        const properties = (node.properties ?? {}) as Record<string, Node>;
        optional += Object.keys(properties).filter((key) => !required.includes(key)).length;
        for (const property of Object.values(properties)) visit(property, def);
      }
      for (const child of [node.items, ...((node.anyOf ?? []) as Node[])]) {
        if (child) visit(child as Node, def);
      }
    };

    const { $defs, ...root } = wireDraftJsonSchema as Node & { $defs: Record<string, Node> };
    refs.set("#", new Set());
    visit(root, "#");
    for (const [name, def] of Object.entries($defs)) {
      refs.set(name, new Set());
      visit(def, name);
    }

    expect(optional).toBeLessThanOrEqual(24);
    expect(unions).toBeLessThanOrEqual(16);

    const reaches = (from: string, target: string, seen = new Set<string>()): boolean =>
      [...(refs.get(from) ?? [])].some(
        (next) => next === target || (!seen.has(next) && reaches(next, target, seen.add(next))),
      );
    for (const name of Object.keys($defs)) expect(reaches(name, name)).toBe(false);
  });
});
