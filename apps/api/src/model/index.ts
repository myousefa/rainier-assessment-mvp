// Chooses the model client at startup: the real one when an API key is configured, or the
// fake one, which answers only recorded sentences, when it isn't.

import { anthropicModelClient } from "./anthropic.ts";
import type { Log, ModelClient } from "./client.ts";
import { fakeModelClient } from "./fake.ts";

export type * from "./client.ts";
export { ModelUnavailableError } from "./client.ts";

/** The model used when ANTHROPIC_MODEL is empty. */
export const DEFAULT_MODEL = "claude-opus-5-5";

export function createModelClient(
  env: { ANTHROPIC_API_KEY?: string; ANTHROPIC_MODEL?: string },
  log: Log,
): ModelClient {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    log.info(
      "ANTHROPIC_API_KEY is empty: using the fake model client, which answers only " +
        "recorded sentences",
    );
    return fakeModelClient();
  }
  return anthropicModelClient({ apiKey, model: env.ANTHROPIC_MODEL || DEFAULT_MODEL }, log);
}
