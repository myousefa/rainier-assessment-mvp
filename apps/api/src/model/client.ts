// What the search pipeline needs from a model (docs/design.md §4): turn one sentence into a
// filter draft, and once at most, repair it. The reply is untrusted text; the pipeline
// parses and checks it.

export type ModelRequest = {
  sentence: string;
  /** The one repair round: the model's previous answer, and what was wrong with it. */
  repair?: { previousAnswer: string; problems: string };
};

/** An answer is the model's text: a filter draft as JSON, untrusted until checked. */
export type ModelReply = { kind: "answer"; text: string } | { kind: "refused" };

export interface ModelClient {
  /** Throws `ModelUnavailableError` when no answer can be had. */
  reply(request: ModelRequest): Promise<ModelReply>;
}

/** The model timed out, errored, or has no answer for this sentence: a 503 to the caller. */
export class ModelUnavailableError extends Error {
  override name = "ModelUnavailableError";
}

/** Where the model clients write. Never given the API key. */
export type Log = { info(message: string): void; error(message: string): void };
