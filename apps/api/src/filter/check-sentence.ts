// Check 2 (docs/design.md §4): the draft against the user's own sentence, in plain string
// code with no model. The shape check in parseFilterDraft guarantees the draft's shape, not
// that it says what the sentence says. It needs only a parsed draft, so it runs beside the
// field-list check, and the one repair round hears both checks' errors.
//
//   - Numbers: every number in the filter is written in the sentence ("15%" gives 15,
//     "three" gives 3), so 0.15 for "15%" fails. A value fixed by the vocabulary ("below
//     cost" → multiple_of_cost < 1) comes from the registry, not the sentence, so it's exempt.
//   - Names: every mention is written in the sentence, word for word.
//   - Comparisons: code sets each operator from the known phrase beside its number. A >, ≥,
//     <, or ≤ with no known phrase there, or any comparison beside a negated phrase ("not
//     more than 15%"), is the user's wording, which asking the model again can't fix, so it
//     isn't repairable. Neither is a number written more than once that doesn't read the same
//     way each time, "no phrase" included: a phrase beside one "2015" says nothing about another.

import type {
  ComparisonOp,
  Condition,
  DraftValue,
  FilterDraft,
  Op,
  Period,
  UnappliedRef,
} from "@app/shared";
import { entities, type TargetDef } from "../registry/index.ts";
import { readingAt } from "./comparison-phrases.ts";
import { type CheckError, checkError } from "./errors.ts";
import { COMPARISON_OPS } from "./schema.ts";
import { containsPhrase, namesMonth, numbersIn } from "./sentence-text.ts";
import { mapWhere } from "./walk.ts";

export type SentenceCheck =
  | { ok: true; draft: FilterDraft }
  /** Repairable errors are worth one repair round; others make the sentence uninterpretable. */
  | { ok: false; repairable: boolean; errors: CheckError[] };

export function checkAgainstSentence(draft: FilterDraft, sentence: string): SentenceCheck {
  const numbers = numbersIn(sentence);
  const repairable: CheckError[] = [];
  const unfixable: CheckError[] = [];

  const written = (value: number) => numbers.some((number) => number.value === value);
  const notWritten = (value: number, path: string) =>
    repairable.push(checkError("number", path, `${value} does not appear in the sentence.`));

  /**
   * The operator the sentence states beside the number, or the model's if it states none.
   * Every place the number is written must read the same way, with "no phrase" as a reading.
   */
  const operatorFor = (value: number, op: ComparisonOp, path: string): ComparisonOp => {
    const readings = new Set(
      numbers.filter((n) => n.value === value).map((n) => readingAt(sentence, n)),
    );
    if (readings.size > 1) {
      unfixable.push(
        readings.has("unknown") ? unknownWording(value, path) : comparedTwice(value, path),
      );
      return op;
    }
    const [reading] = readings;
    switch (reading) {
      case undefined:
        notWritten(value, path);
        return op;
      case "unknown":
        unfixable.push(unknownWording(value, path));
        return op;
      case "none":
        if (op !== "eq") unfixable.push(unknownWording(value, path));
        return op;
      default:
        return reading;
    }
  };

  const checkPeriod = (period: Period, path: string) => {
    if ("relative" in period) return;
    const { year, quarter, month } = period;
    if (year !== undefined && !written(year)) notWritten(year, `${path}.year`);
    if (quarter !== undefined && !written(quarter)) notWritten(quarter, `${path}.quarter`);
    if (month !== undefined && !written(month) && !namesMonth(sentence, month)) {
      notWritten(month, `${path}.month`);
    }
  };

  draft.mentions.forEach((mention, i) => {
    if (!containsPhrase(sentence, mention.text)) {
      repairable.push(
        checkError(
          "name",
          `mentions[${i}].text`,
          `"${mention.text}" does not appear in the sentence. Copy names exactly as typed.`,
        ),
      );
    }
  });

  const where =
    draft.where &&
    mapWhere<DraftValue, DraftValue, UnappliedRef>(draft.where, entities[draft.entity], "where", {
      condition(condition, target, path) {
        const { op, value } = condition;
        if (typeof value === "number" && isComparison(op)) {
          if (fromVocabulary(condition, target, sentence)) return condition;
          return { ...condition, op: operatorFor(value, op, `${path}.value`) };
        }
        if (isPeriod(value)) checkPeriod(value.period, `${path}.value.period`);
        return condition;
      },
      relation(relation, _target, path) {
        if (relation.quantifier !== "count") return relation;
        const { count } = relation;
        const op = operatorFor(count.value, count.op, `${path}.count.value`);
        return { ...relation, count: { ...count, op } };
      },
    });

  if (unfixable.length > 0) return { ok: false, repairable: false, errors: unfixable };
  if (repairable.length > 0) return { ok: false, repairable: true, errors: repairable };
  return { ok: true, draft: { ...draft, where } };
}

function unknownWording(value: number, path: string): CheckError {
  return checkError(
    "comparison",
    path,
    `No known comparison wording beside ${value}. Write it as "at least ${value}", ` +
      `"more than ${value}", "at most ${value}", or "less than ${value}".`,
  );
}

function comparedTwice(value: number, path: string): CheckError {
  return checkError(
    "comparison",
    path,
    `${value} is compared in more than one way in the sentence.`,
  );
}

/** The condition is exactly a vocabulary entry's meaning, and the sentence uses its phrase. */
function fromVocabulary(condition: Condition<DraftValue>, target: TargetDef, sentence: string) {
  return target.vocabulary.some(
    ({ phrases, means }) =>
      "field" in means &&
      means.field === condition.field &&
      means.op === condition.op &&
      means.value === condition.value &&
      phrases.some((phrase) => containsPhrase(sentence, phrase)),
  );
}

function isComparison(op: Op): op is ComparisonOp {
  return (COMPARISON_OPS as readonly Op[]).includes(op);
}

function isPeriod(value: DraftValue | undefined): value is { period: Period } {
  return typeof value === "object" && !Array.isArray(value) && "period" in value;
}
