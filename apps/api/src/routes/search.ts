// POST /api/search: a sentence to records (docs/api.md).

import { randomUUID } from "node:crypto";
import type { SearchResponse } from "@app/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { badRequest } from "../api-error.ts";
import { type SearchDeps, search } from "../search/search.ts";
import { cleanSentence, MAX_SENTENCE_LENGTH, sentenceLength } from "../search/sentence.ts";

const searchRequest = z.strictObject({ sentence: z.string() });

export function searchRoute(app: FastifyInstance, deps: SearchDeps): void {
  app.post("/search", async (request): Promise<SearchResponse> => {
    const body = searchRequest.safeParse(request.body);
    if (!body.success) throw badRequest('The body must be {"sentence": "…"}.');

    // Checked before the model is called (design.md §6): as typed, which is how the page's
    // counter counts, and once cleaned, because NFKC can turn one character into up to 18.
    const limit = `the limit is ${MAX_SENTENCE_LENGTH}.`;
    const typed = sentenceLength(body.data.sentence);
    if (typed > MAX_SENTENCE_LENGTH) {
      throw badRequest(`The sentence is ${typed} characters long; ${limit}`);
    }
    const sentence = cleanSentence(body.data.sentence);
    const cleaned = sentenceLength(sentence);
    if (cleaned > MAX_SENTENCE_LENGTH) {
      throw badRequest(
        `Once its characters are normalized, the sentence is ${cleaned} characters long; ${limit}`,
      );
    }
    if (sentence === "") throw badRequest("The sentence is empty.");

    const queryId = randomUUID();
    const log = request.log.child({ queryId });
    return search(deps, { orgId: request.orgId, queryId, sentence }, log);
  });
}
