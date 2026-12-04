// Admitting a sentence (design.md §2, step 1), before the model sees it.

export const MAX_SENTENCE_LENGTH = 500;

/** Unicode code points after trimming: how the page's counter counts (docs/api.md). */
export function sentenceLength(text: string): number {
  return [...text.trim()].length;
}

/**
 * The sentence as the model and the checks read it. NFKC turns compatibility forms such as
 * full-width digits into plain ones. Invisible format characters (zero-width spaces, direction
 * marks) are removed, and control characters and runs of spaces become one space.
 */
export function cleanSentence(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim();
}
