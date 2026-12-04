// The real model client (docs/design.md §4): one request per model turn, with the output
// held to the filter's JSON Schema. Failures become ModelUnavailableError, a 503 to the
// caller; a refusal is an answer of its own, which the pipeline reports as uninterpretable.

import Anthropic from "@anthropic-ai/sdk";
import { filterDraftJsonSchema } from "../filter/schema.ts";
import {
  type Log,
  type ModelClient,
  type ModelReply,
  type ModelRequest,
  ModelUnavailableError,
} from "./client.ts";
import { SYSTEM_PROMPT } from "./prompt.ts";

const TIMEOUT_MS = 25_000;

export function anthropicModelClient(
  config: { apiKey: string; model: string },
  log: Log,
): ModelClient {
  // The key is passed explicitly, so a local sign-in profile is never used in its place.
  const client = new Anthropic({ apiKey: config.apiKey });

  return {
    async reply(request) {
      let message: Anthropic.Beta.BetaMessage;
      try {
        message = await client.beta.messages.create(
          {
            model: config.model,
            max_tokens: 16_000,
            // If the model declines, the provider retries on its default fallback model.
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            // Thinking is always on for this model, and no sampling parameters are sent:
            // the model rejects both. Low effort is enough to fill in a filter.
            system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
            messages: messagesFor(request),
            output_config: {
              effort: "low",
              format: { type: "json_schema", schema: filterDraftJsonSchema },
            },
          },
          // One attempt, one timeout, then 503 (design §8). A retry would double the wait,
          // and a 429's retry-after could add any amount to it.
          { timeout: TIMEOUT_MS, maxRetries: 0 },
        );
      } catch (error) {
        if (error instanceof Anthropic.APIError) {
          log.error(`Model call failed: ${error.status ?? error.name}`);
          throw new ModelUnavailableError("The model call failed.", { cause: error });
        }
        throw error;
      }
      return readReply(message, log);
    },
  };
}

/** The sentence, then on a repair the previous answer and what was wrong with it. */
function messagesFor({ sentence, repair }: ModelRequest): Anthropic.Beta.BetaMessageParam[] {
  const first: Anthropic.Beta.BetaMessageParam = { role: "user", content: sentence };
  if (!repair) return [first];
  return [
    first,
    { role: "assistant", content: repair.previousAnswer },
    { role: "user", content: repair.problems },
  ];
}

function readReply(message: Anthropic.Beta.BetaMessage, log: Log): ModelReply {
  if (message.stop_reason === "refusal") return { kind: "refused" };
  if (message.stop_reason === "max_tokens") {
    log.error("Model answer was cut off at max_tokens");
    throw new ModelUnavailableError("The model's answer was cut off.");
  }
  // After a fallback, a non-streaming reply leaves out the declined attempt's output: the
  // fallback model answers the whole request again, after a fallback block. So the text
  // blocks hold only the serving model's answer, and joining them gives it.
  const text = message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  return { kind: "answer", text };
}
