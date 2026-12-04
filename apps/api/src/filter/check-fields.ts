// Check 1 (docs/design.md §4): the filter against the field list. Every field exists on
// its target, every operator suits the field's type, every value is allowed, every
// mention reference resolves, and every unapplied phrase is marked where it belongs.
// Enum values come back in their stored form ("UK" → GB).
//
// Drafts and bound filters get the same checks (docs/api.md). Only how names and dates
// are written differs: a draft names records by mention and dates by period; a bound
// filter carries record ids and exact dates.

import type {
  BoundFilter,
  BoundValue,
  Condition,
  DraftValue,
  FilterDraft,
  Mention,
  Op,
  Period,
  RecordRef,
  Ref,
  RelationCondition,
  Sort,
  UnappliedRef,
  Where,
} from "@app/shared";
import { isDecimalAmount } from "@app/shared";
import {
  type EntityDef,
  type EnumValue,
  entities,
  type FieldDef,
  lookup,
  matchEnumValue,
  opsFor,
  type TargetDef,
} from "../registry/index.ts";
import { type CheckError, type CheckResult, checkError } from "./errors.ts";
import { checkUnappliedPlacement } from "./unapplied.ts";
import { mapWhere } from "./walk.ts";

type Errors = CheckError[];
type ReferenceField = Extract<FieldDef, { type: "reference" }>;

/** The checks that depend on how a filter writes names, dates, and amounts. */
type ValueRules<V> = {
  date(op: Op, value: V, path: string, errors: Errors): void;
  /** An amount compared with a money field: only a fixed-currency field takes one. */
  money(name: string, value: V, path: string, errors: Errors): void;
  /** One record reference: the value of `eq`, or one item of an `in` list. */
  reference(field: ReferenceField, name: string, item: unknown, path: string, errors: Errors): void;
};

export function checkDraftFields(draft: FilterDraft): CheckResult<FilterDraft> {
  const errors: Errors = [];
  const mentions = indexMentions(draft.mentions, errors);
  const entity = entities[draft.entity];
  const where = draft.where && checkWhere(draft.where, entity, draftRules(mentions), errors);
  checkSort(draft.sort, entity, errors);
  errors.push(...checkUnappliedPlacement(draft));

  const used = new Set(draft.where ? refsIn(draft.where) : []);
  draft.mentions.forEach((mention, i) => {
    if (!used.has(mention.id)) {
      errors.push(
        checkError("ref", `mentions[${i}]`, `${describe(mention)} is not used by any condition`),
      );
    }
  });
  return result(errors, { ...draft, where });
}

export function checkBoundFields(filter: BoundFilter): CheckResult<BoundFilter> {
  const errors: Errors = [];
  const entity = entities[filter.entity];
  const where = filter.where && checkWhere(filter.where, entity, boundRules, errors);
  checkSort(filter.sort, entity, errors);
  return result(errors, { ...filter, where });
}

function result<T>(errors: Errors, value: T): CheckResult<T> {
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value };
}

// ---- The where tree ------------------------------------------------------------------

function checkWhere<V, Leaf extends UnappliedRef>(
  where: Where<V, Leaf>,
  entity: EntityDef,
  rules: ValueRules<V>,
  errors: Errors,
) {
  return mapWhere<V, V, Leaf>(where, entity, "where", {
    // An empty `or` matches no record. Code that drops empty lists would turn it into every record.
    group: (op, items, path) => {
      if (items.length === 0) {
        errors.push(checkError("shape", path, `${op} needs at least one condition`));
      }
    },
    condition: (condition, target, path) => checkCondition(condition, target, path, rules, errors),
    relation: (relation, target, path) => checkRelation(relation, target, path, errors),
  });
}

function checkCondition<V>(
  condition: Condition<V>,
  target: TargetDef,
  path: string,
  rules: ValueRules<V>,
  errors: Errors,
): Condition<V> {
  const name = condition.field;
  const field = lookup(target.fields, name);
  if (!field) {
    const known = Object.keys(target.fields).filter((key) => target.fields[key]?.filterable);
    errors.push(
      checkError(
        "field",
        `${path}.field`,
        `"${name}" is not a field of ${target.name}. Fields: ${known.join(", ")}`,
      ),
    );
    return condition;
  }
  if (!field.filterable) {
    errors.push(
      checkError(
        "field",
        `${path}.field`,
        `${name} can't be filtered on; name a record by mention`,
      ),
    );
    return condition;
  }
  const ops = opsFor(field);
  if (!ops.includes(condition.op)) {
    errors.push(
      checkError(
        "op",
        `${path}.op`,
        `${condition.op} does not apply to ${name} (${field.type}). Allowed: ${ops.join(", ")}`,
      ),
    );
    return condition;
  }
  const value = checkValue(field, name, condition, `${path}.value`, rules, errors);
  return { ...condition, value };
}

/** Checks a condition's value against its field's type, and returns it in stored form. */
function checkValue<V>(
  field: FieldDef,
  name: string,
  { op, value }: Condition<V>,
  path: string,
  rules: ValueRules<V>,
  errors: Errors,
): V | undefined {
  if (op === "is_null" || op === "is_not_null") {
    if (value !== undefined) errors.push(checkError("value", path, `${op} takes no value`));
    return value;
  }
  if (value === undefined) {
    errors.push(checkError("value", path, `${op} needs a value`));
    return value;
  }

  switch (field.type) {
    case "enum":
      // Stored enum values are plain strings, which every kind of filter can hold.
      return canonicalEnum(field.values, name, op, value, path, errors) as V;
    case "text":
      checkText(op, value, path, errors);
      break;
    case "money":
      rules.money(name, value, path, errors);
      break;
    case "number":
    case "percent":
      // A year column is a smallint: Postgres would fail on any other number, not match none.
      if (field.type === "number" && field.year) {
        if (!isWholeIn(value, FIRST_YEAR, LAST_YEAR)) {
          errors.push(
            checkError("value", path, `${name} is a year, a whole number from 1000 to 9999`),
          );
        }
      } else if (typeof value !== "number" || !Number.isFinite(value)) {
        errors.push(checkError("value", path, `${name} needs a number`));
      }
      break;
    case "boolean":
      if (typeof value !== "boolean") {
        errors.push(checkError("value", path, `${name} needs true or false`));
      }
      break;
    case "date":
      rules.date(op, value, path, errors);
      break;
    case "reference":
      if (op === "in") {
        checkList(value, path, errors, (item, itemPath) =>
          rules.reference(field, name, item, itemPath, errors),
        );
      } else {
        rules.reference(field, name, value, path, errors);
      }
      break;
  }
  return value;
}

function checkRelation<V, Leaf>(
  relation: RelationCondition<V, Leaf>,
  target: TargetDef,
  path: string,
  errors: Errors,
): RelationCondition<V, Leaf> {
  if (!lookup(target.relations, relation.relation)) {
    const known = Object.keys(target.relations);
    errors.push(
      checkError(
        "relation",
        `${path}.relation`,
        `"${relation.relation}" is not a relation of ${target.name}. ` +
          `Relations: ${known.join(", ") || "none"}`,
      ),
    );
  }
  // A count compares with a bigint, so it stays well inside one.
  if (relation.quantifier === "count" && !isWholeIn(relation.count.value, 0, MAX_COUNT)) {
    errors.push(
      checkError("value", `${path}.count.value`, "a count is a whole number from 0 to 1,000,000"),
    );
  }
  return relation;
}

// ---- Values that read the same in drafts and bound filters ----------------------------

// The values Postgres can compare. Outside them the query fails with a 500 instead of a 422.
const FIRST_YEAR = 1000;
const LAST_YEAR = 9999;
const FIRST_DATE = "1000-01-01";
const LAST_DATE = "9999-12-31";
const MAX_COUNT = 1_000_000;

function isWholeIn(value: unknown, min: number, max: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** The value in its stored form, or as given when it isn't allowed (an error is recorded). */
function canonicalEnum(
  values: readonly EnumValue[],
  name: string,
  op: Op,
  value: unknown,
  path: string,
  errors: Errors,
): unknown {
  const one = (item: unknown, itemPath: string) => {
    const match = typeof item === "string" ? matchEnumValue(values, item) : undefined;
    if (match === undefined) {
      errors.push(
        checkError(
          "enum",
          itemPath,
          `${JSON.stringify(item)} is not a valid ${name}. ${allowed(values)}`,
        ),
      );
    }
    return match ?? item;
  };
  return op === "in" ? checkList(value, path, errors, one) : one(value, path);
}

function allowed(values: readonly EnumValue[]): string {
  const shown = values.slice(0, 10).map((v) => v.value);
  return `Allowed: ${shown.join(", ")}${values.length > shown.length ? ", …" : ""}`;
}

function checkText(op: Op, value: unknown, path: string, errors: Errors): void {
  const one = (item: unknown, itemPath: string) => {
    if (typeof item !== "string" || item.trim() === "") {
      errors.push(checkError("value", itemPath, "needs text"));
    }
  };
  if (op === "in") checkList(value, path, errors, one);
  else one(value, path);
}

/** `in` takes a non-empty list. Checks each item and returns the list rebuilt from them. */
function checkList(
  value: unknown,
  path: string,
  errors: Errors,
  item: (item: unknown, itemPath: string) => unknown,
): unknown {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(checkError("value", path, "in needs a non-empty list"));
    return value;
  }
  return value.map((entry, i) => item(entry, `${path}[${i}]`));
}

// ---- Drafts: names as mentions, dates as periods ----------------------------------------

function draftRules(mentions: Map<string, Mention>): ValueRules<DraftValue> {
  return {
    date(op, value, path, errors) {
      if (!isObject(value) || !("period" in value)) {
        errors.push(
          checkError("value", path, `${op} needs a period, such as {"period":{"month":3}}`),
        );
      } else {
        checkPeriod(value.period, `${path}.period`, errors);
      }
    },
    // Amounts written in a sentence ("over $500m") are outside the filter language (design §8).
    money(name, _value, path, errors) {
      errors.push(
        checkError(
          "value",
          path,
          `${name} can't be compared with an amount from a sentence. ` +
            "Leave the condition out and list the phrase in unapplied.",
        ),
      );
    },
    reference(field, name, item, path, errors) {
      if (!isRef(item)) {
        errors.push(checkError("value", path, `${name} needs a mention reference {"ref": id}`));
        return;
      }
      const mention = mentions.get(item.ref);
      if (!mention) {
        errors.push(checkError("ref", path, `"${item.ref}" is not a declared mention`));
      } else if (!mention.types.includes(field.referenceTo)) {
        errors.push(
          checkError(
            "ref",
            path,
            `${name} needs a mention typed ${field.referenceTo}, but ${describe(mention)} ` +
              `is typed ${mention.types.join(", ")}`,
          ),
        );
      }
    },
  };
}

function checkPeriod(period: Period, path: string, errors: Errors): void {
  if ("relative" in period) return;
  const { year, quarter, month } = period;
  if (year === undefined && quarter === undefined && month === undefined) {
    errors.push(checkError("value", path, "a period needs a year, a quarter, or a month"));
  }
  if (year !== undefined && !(Number.isInteger(year) && year >= 1000 && year <= 9999)) {
    errors.push(checkError("value", `${path}.year`, `${year} is not a four-digit year`));
  }
  if (month !== undefined && !(Number.isInteger(month) && month >= 1 && month <= 12)) {
    errors.push(checkError("value", `${path}.month`, `${month} is not a month from 1 to 12`));
  }
  if (quarter !== undefined && month !== undefined) {
    errors.push(checkError("value", path, "a period has a quarter or a month, not both"));
  }
}

function indexMentions(mentions: Mention[], errors: Errors): Map<string, Mention> {
  const byId = new Map<string, Mention>();
  mentions.forEach((mention, i) => {
    if (byId.has(mention.id)) {
      errors.push(checkError("ref", `mentions[${i}].id`, `"${mention.id}" is declared twice`));
    }
    if (mention.text.trim() === "") {
      errors.push(checkError("ref", `mentions[${i}].text`, "a mention needs the name as typed"));
    }
    byId.set(mention.id, mention);
  });
  return byId;
}

/** Every mention id the conditions point to, whether or not the condition is valid. */
function refsIn(where: Where<DraftValue, UnappliedRef>): string[] {
  if ("unapplied" in where) return [];
  if ("and" in where) return where.and.flatMap(refsIn);
  if ("or" in where) return where.or.flatMap(refsIn);
  if ("not" in where) return refsIn(where.not);
  if ("relation" in where) return where.where ? refsIn(where.where) : [];
  const values = Array.isArray(where.value) ? where.value : [where.value];
  return values.filter(isRef).map((value) => value.ref);
}

function describe(mention: Mention): string {
  return `mention ${mention.id} ("${mention.text}")`;
}

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRef(value: unknown): value is Ref {
  return isObject(value) && "ref" in value;
}

// ---- Bound filters: record ids and exact dates ---------------------------------------------

const boundRules: ValueRules<BoundValue> = {
  date(op, value, path, errors) {
    if (op === "during") {
      const range = isObject(value) && "range" in value ? value.range : undefined;
      if (!range || (range.from === undefined && range.to === undefined)) {
        errors.push(checkError("value", path, 'during needs a {"range":{"from","to"}}'));
        return;
      }
      checkDate(range.from, `${path}.range.from`, errors);
      checkDate(range.to, `${path}.range.to`, errors);
      if (range.from !== undefined && range.to !== undefined && range.from >= range.to) {
        errors.push(checkError("value", path, "a range's from must be before its to"));
      }
    } else if (!isObject(value) || !("date" in value)) {
      errors.push(checkError("value", path, `${op} needs a {"date":"YYYY-MM-DD"}`));
    } else {
      checkDate(value.date, `${path}.date`, errors);
    }
  },
  // A decimal string stays exact all the way to its numeric SQL parameter; a number could not.
  money(name, value, path, errors) {
    if (typeof value !== "string" || !isDecimalAmount(value)) {
      errors.push(
        checkError(
          "value",
          path,
          `${name} takes an amount as a string with up to 15 digits and at most 2 decimal ` +
            `places, such as "500000000" or "1250.50"`,
        ),
      );
    }
  },
  // Only the id is input: its type and name are re-read when it is looked up in the
  // caller's organization, so the type sent with it proves nothing here.
  reference(field, name, item, path, errors) {
    if (!isRecordRef(item)) {
      errors.push(
        checkError("value", path, `${name} needs a {"record"} of type ${field.referenceTo}`),
      );
    }
  },
};

/** A calendar date Postgres can compare: "0000-01-01" is ISO, but Postgres has no year 0. */
function checkDate(date: string | undefined, path: string, errors: Errors): void {
  if (date === undefined) return;
  const day = new Date(`${date}T00:00:00Z`);
  const valid = !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === date;
  if (!valid || date < FIRST_DATE || date > LAST_DATE) {
    errors.push(
      checkError(
        "value",
        path,
        `${JSON.stringify(date)} is not a date from 1000-01-01 to 9999-12-31`,
      ),
    );
  }
}

function isRecordRef(value: unknown): value is RecordRef {
  return isObject(value) && "record" in value;
}

// ---- Sort ---------------------------------------------------------------------------------

function checkSort(sort: Sort[] | undefined, entity: EntityDef, errors: Errors): void {
  const seen = new Set<string>();
  sort?.forEach(({ field }, i) => {
    const path = `sort[${i}].field`;
    if (!lookup(entity.fields, field)?.sortable) {
      const sortable = Object.keys(entity.fields).filter((key) => entity.fields[key]?.sortable);
      errors.push(
        checkError(
          "field",
          path,
          `can't sort ${entity.name} by "${field}". Sortable: ${sortable.join(", ")}`,
        ),
      );
    } else if (seen.has(field)) {
      errors.push(checkError("field", path, `${field} is already sorted on`));
    }
    seen.add(field);
  });
}
