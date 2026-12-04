// Binding a checked draft (design.md §2, step 4). Each mention reference becomes the record
// the resolver found for it, and each period becomes exact dates, counted from the reference
// date. What comes out is a bound filter: the shape the page shows, edits, and sends back.

import type {
  BoundFilter,
  BoundValue,
  DraftValue,
  Entity,
  Mention,
  Op,
  Period,
  RecordRef,
  Ref,
} from "@app/shared";
import { dayBefore } from "../dates.ts";
import { mapWhere } from "../filter/walk.ts";
import type { FoundRecord } from "../names/resolve.ts";
import { entities, type FieldDef, lookup, type TargetDef } from "../registry/index.ts";
import type { CheckedDraft } from "./interpret.ts";
import { periodDates } from "./periods.ts";
import { readingsFor } from "./readings.ts";

/** A name to look up: one mention, as one record type its conditions need. */
export type NameToFind = { mention: Mention; type: Entity };

/** The record found for a mention as a type. Every name to find was found before binding. */
export type FoundFor = (mentionId: string, type: Entity) => FoundRecord;

export type Bound = {
  filter: BoundFilter;
  /**
   * Every assumption the filter relies on: the readings in design.md §9, including how the
   * reference date chose each period's year when the sentence didn't say it, and that a
   * negated condition includes unknown values (§3).
   */
  assumptions: string[];
};

/**
 * Each mention with the record type each condition that names it needs. The field decides
 * the type: a mention the model typed both fund and vehicle, compared with a holding's
 * vehicle, is looked up among vehicles only.
 */
export function namesToFind(draft: CheckedDraft): NameToFind[] {
  if (!draft.where) return [];
  const mentions = new Map(draft.mentions.map((mention) => [mention.id, mention]));
  const names = new Map<string, NameToFind>();
  mapWhere(draft.where, entities[draft.entity], "where", {
    condition(condition, target) {
      const field = fieldOf(target, condition.field);
      if (field.type !== "reference") return condition;
      for (const { ref } of refsIn(condition.value)) {
        const mention = mentions.get(ref);
        if (!mention) throw new Error(`Checked draft refers to an undeclared mention ${ref}`);
        names.set(`${ref} ${field.referenceTo}`, { mention, type: field.referenceTo });
      }
      return condition;
    },
    relation: (relation) => relation,
  });
  return [...names.values()];
}

export function bindDraft(draft: CheckedDraft, found: FoundFor, referenceDate: string): Bound {
  const assumptions = new Set<string>();
  const { entity, sort } = draft;
  const where =
    draft.where &&
    mapWhere<DraftValue, BoundValue>(draft.where, entities[entity], "where", {
      condition({ value, ...condition }, target) {
        if (value === undefined) return condition;
        const field = fieldOf(target, condition.field);
        const toRecord = ({ ref }: Ref): RecordRef => {
          if (field.type !== "reference") throw new Error(`${condition.field} takes no record`);
          return { record: found(ref, field.referenceTo) };
        };
        const toDates = (period: Period) => {
          const dates = periodDates(period, referenceDate);
          if (dates.assumption) assumptions.add(dates.assumption);
          return datesFor(condition.op, dates);
        };
        return { ...condition, value: bindValue(value, toRecord, toDates) };
      },
      relation: ({ where: _draftWhere, ...relation }) => relation,
    });
  const filter: BoundFilter = { entity, ...(where && { where }), ...(sort && { sort }) };
  return { filter, assumptions: [...assumptions, ...readingsFor(filter)] };
}

function bindValue(
  value: DraftValue,
  toRecord: (ref: Ref) => RecordRef,
  toDates: (period: Period) => BoundValue,
): BoundValue {
  if (Array.isArray(value)) return value.map((item) => (isRef(item) ? toRecord(item) : item));
  if (typeof value !== "object") return value;
  return "ref" in value ? toRecord(value) : toDates(value.period);
}

/**
 * A period's dates in the form the operator compares with. A period is half-open, so
 * "after March" is after its last day and "before March" is before its first.
 */
function datesFor(op: Op, { from, to }: { from: string; to: string }): BoundValue {
  switch (op) {
    case "during":
      return { range: { from, to } };
    case "before":
    case "on_or_after":
      return { date: from };
    case "after":
    case "on_or_before":
      return { date: dayBefore(to) };
    default:
      throw new Error(`${op} does not take a period`);
  }
}

function fieldOf(target: TargetDef, name: string): FieldDef {
  const field = lookup(target.fields, name);
  if (!field) throw new Error(`Checked draft names an unknown field ${target.name}.${name}`);
  return field;
}

function refsIn(value: DraftValue | undefined): Ref[] {
  const items = Array.isArray(value) ? value : [value];
  return items.filter(isRef);
}

function isRef(value: unknown): value is Ref {
  return typeof value === "object" && value !== null && "ref" in value;
}
