// Plain string reading of the user's sentence: where its numbers are, and whether it
// contains a phrase. No model involved.

export type NumberInSentence = { value: number; start: number; end: number };

/** Pattern pieces for a word boundary that also works next to punctuation and accents. */
export const wordStart = "(?<![\\p{L}\\p{N}])";
export const wordEnd = "(?![\\p{L}\\p{N}])";

const NUMBER_WORDS = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

// "15", "15.5", "1,000", "-5". Letters may touch the digits, so "Q3", "15%", and "1.5x"
// all count. A minus sign counts only at the start of a word, not in "2026-03".
const DIGITS = /(?:(?<![\p{L}\p{N}])-)?(?<![\d.,])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/gu;
const WORDS = new RegExp(`${wordStart}(${NUMBER_WORDS.join("|")})${wordEnd}`, "giu");

/** Every number written in the sentence, in digits or as a word from one to ten. */
export function numbersIn(sentence: string): NumberInSentence[] {
  const digits = [...sentence.matchAll(DIGITS)].map((match) => ({
    value: Number(match[0].replaceAll(",", "")),
    start: match.index,
    end: match.index + match[0].length,
  }));
  const words = [...sentence.matchAll(WORDS)].map((match) => ({
    value: NUMBER_WORDS.indexOf(match[0].toLowerCase()) + 1,
    start: match.index,
    end: match.index + match[0].length,
  }));
  return [...digits, ...words];
}

/** Whether the sentence contains the phrase as whole words, ignoring case and spacing. */
export function containsPhrase(sentence: string, phrase: string): boolean {
  return new RegExp(`${wordStart}${phrasePattern(phrase)}${wordEnd}`, "iu").test(sentence);
}

/** Whether the sentence names the month (1-12), in full or abbreviated: "March", "Mar". */
export function namesMonth(sentence: string, month: number): boolean {
  const name = MONTHS[month - 1];
  return (
    name !== undefined &&
    (containsPhrase(sentence, name) || containsPhrase(sentence, name.slice(0, 3)))
  );
}

/** A phrase as a pattern: its words in order, separated by any whitespace. */
export function phrasePattern(phrase: string): string {
  return phrase
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
}
