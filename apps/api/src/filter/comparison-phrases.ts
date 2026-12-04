// The comparison wording code knows (docs/design.md §4). When one of these phrases sits
// beside a number, code sets the operator, whatever the model wrote. Wording that isn't
// listed, a typo such as "at less 15%" or a new phrase such as "north of 15%", is never
// guessed. Adding a phrase is one string in one list.

import type { ComparisonOp } from "@app/shared";
import { type NumberInSentence, phrasePattern, wordEnd, wordStart } from "./sentence-text.ts";

export type Comparison = Exclude<ComparisonOp, "eq">;

/** `before` phrases come right before the number; `after` phrases follow it. */
export const COMPARISON_PHRASES: Record<Comparison, { before: string[]; after: string[] }> = {
  gte: {
    before: ["at least", "no less than", "a minimum of"],
    after: ["or more", "or higher", "or above", "or later"],
  },
  gt: {
    before: ["above", "over", "more than", "greater than", "exceeding", "after"],
    after: [],
  },
  lte: {
    before: ["at most", "no more than", "up to", "a maximum of"],
    after: ["or less", "or lower", "or below", "or earlier"],
  },
  lt: {
    before: ["below", "under", "less than", "lower than", "before"],
    after: [],
  },
};

/** Words allowed between a number and a phrase after it: "a 2019 vintage or later". */
const WORDS_BETWEEN = 2;

type Matcher = { op: Comparison; pattern: RegExp };

const phrases = (side: "before" | "after") =>
  Object.entries(COMPARISON_PHRASES)
    .flatMap(([op, sides]) => sides[side].map((phrase) => ({ op: op as Comparison, phrase })))
    // Longest first, so "no more than" (≤) wins over the "more than" (>) inside it.
    .sort((a, b) => b.phrase.length - a.phrase.length);

const BEFORE: Matcher[] = phrases("before").map(({ op, phrase }) => ({
  op,
  pattern: new RegExp(`${wordStart}${phrasePattern(phrase)}\\s+$`, "iu"),
}));

// A unit stuck to the number ("15%", "1.5x"), then a few plain words, then the phrase.
const between = `(?:\\s+(?!(?:and|or)${wordEnd})\\p{L}+){0,${WORDS_BETWEEN}}`;
const AFTER: Matcher[] = phrases("after").map(({ op, phrase }) => ({
  op,
  pattern: new RegExp(`^(?:%|x)?${between}\\s+${phrasePattern(phrase)}${wordEnd}`, "iu"),
}));

/** The comparisons stated beside one number in the sentence: none, one, or a conflicting two. */
export function comparisonsAt(sentence: string, number: NumberInSentence): Comparison[] {
  const before = BEFORE.find((m) => m.pattern.test(sentence.slice(0, number.start)));
  const after = AFTER.find((m) => m.pattern.test(sentence.slice(number.end)));
  return [...new Set([before?.op, after?.op].filter((op) => op !== undefined))];
}
