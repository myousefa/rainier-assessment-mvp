// The golden answers in data-model.md §2, keyed by the start of each brief sentence. The
// integration tests and the live check both read them from here, so they can't drift apart.

import { BRIEF_SENTENCES } from "../src/model/recordings.ts";

/** A row count, the rows' names in order, or "not found" for a name the organization lacks. */
export type Golden = number | string[] | "not found";

const GOLDEN: [start: string, alder: Golden, birchwood: Golden][] = [
  ["Credit funds", 4, 1],
  ["Software companies", 12, 22],
  [
    "Funds from Kestrel",
    ["Kestrel Growth Fund I", "Kestrel Growth Fund II"],
    ["Kestrel Growth Fund IV"],
  ],
  ["Real estate", 123, 118],
  ["Assets we hold", 18, "not found"],
  ["Trusts", ["Alder Family Trust"], ["Birchwood Pooled Trust"]],
  ["Founders", 1247, 1253],
  ["Firms", 44, 56],
];

/** A brief sentence's answers, Alder's then Birchwood's. Throws for a sentence with none. */
export function goldenFor(sentence: string): [alder: Golden, birchwood: Golden] {
  const found = GOLDEN.find(([start]) => sentence.startsWith(start));
  if (!found) throw new Error(`No golden answer for "${sentence}"`);
  return [found[1], found[2]];
}

/** The brief sentence that starts with these words. */
export function briefSentence(start: string): string {
  const found = BRIEF_SENTENCES.find(({ sentence }) => sentence.startsWith(start));
  if (!found) throw new Error(`No brief sentence starts "${start}"`);
  return found.sentence;
}
