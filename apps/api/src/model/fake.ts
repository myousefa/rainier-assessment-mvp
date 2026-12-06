// The model client used when no API key is configured: it answers only sentences it has a
// recorded draft for (recordings.ts), so the API runs end to end with no model calls.
// Any other sentence gets the same 503 a failed model call would.

import { type ModelClient, ModelUnavailableError } from "./client.ts";
import { BRIEF_SENTENCES, WORKED_EXAMPLES } from "./recordings.ts";

export function fakeModelClient(): ModelClient {
  const answers = new Map(
    [...WORKED_EXAMPLES, ...BRIEF_SENTENCES].map(({ sentence, draft }) => [
      normalize(sentence),
      JSON.stringify(draft),
    ]),
  );
  return {
    async reply({ sentence }) {
      const text = answers.get(normalize(sentence));
      if (text === undefined) {
        throw new ModelUnavailableError("The fake model has no recording for this sentence.");
      }
      return { kind: "answer", text };
    },
  };
}

function normalize(sentence: string): string {
  return sentence.trim().replace(/\s+/g, " ").toLowerCase();
}
