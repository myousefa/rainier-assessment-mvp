// A sentence to records, end to end (design.md §2). The model reads the sentence first, with
// no database connection held. Then one transaction for the organization finds the names,
// binds them and the dates, and reads the first page.

import type { MatchedName, NameProblem, SearchResponse } from "@app/shared";
import { type Pool, withOrg } from "../db/index.ts";
import { readOrganization } from "../db/organization.ts";
import type { Log, ModelClient } from "../model/index.ts";
import { type FoundRecord, resolveName } from "../names/resolve.ts";
import type { Cursors } from "../query/cursor.ts";
import { interpretation } from "../query/interpretation.ts";
import { readPage } from "../query/page.ts";
import { bindDraft, namesToFind } from "./bind.ts";
import { interpret } from "./interpret.ts";

export type SearchDeps = { pool: Pool; model: ModelClient; cursors: Cursors };

export type SearchRequestFor = { orgId: string; queryId: string; sentence: string };

/** Throws ModelUnavailableError or QueryTimeoutError when either one can't answer. */
export async function search(
  { pool, model, cursors }: SearchDeps,
  { orgId, queryId, sentence }: SearchRequestFor,
  log: Log,
): Promise<SearchResponse> {
  const base = { queryId, sentence };
  const interpreted = await interpret(sentence, model, log);
  if (!("draft" in interpreted)) return { ...base, ...interpreted };
  const { draft } = interpreted;

  return withOrg(pool, orgId, async (db) => {
    const found = new Map<string, FoundRecord>();
    const matchedNames: MatchedName[] = [];
    const names: NameProblem[] = [];
    for (const { mention, type } of namesToFind(draft)) {
      const resolution = await resolveName(db, orgId, mention.text, type);
      if (resolution.found) {
        const { record, alternatives } = resolution;
        found.set(`${mention.id} ${type}`, record);
        matchedNames.push({ text: mention.text, record, alternatives });
      } else {
        const { problem, candidates } = resolution;
        names.push({ text: mention.text, problem, candidates });
      }
    }
    // The message reads the same whether a name is in another organization or nowhere.
    if (names.length > 0) {
      return {
        ...base,
        status: "invalid",
        message:
          "A name in this sentence matches no record or more than one, so no records are shown.",
        names,
      };
    }

    const { referenceDate } = await readOrganization(db, orgId);
    const bound = bindDraft(
      draft,
      (mentionId, type) => {
        const record = found.get(`${mentionId} ${type}`);
        if (!record) throw new Error(`Mention ${mentionId} was not looked up as a ${type}`);
        return record;
      },
      referenceDate,
    );
    return {
      ...base,
      status: interpreted.status,
      interpretation: interpretation(bound.filter),
      filter: bound.filter,
      matchedNames,
      assumptions: [...interpreted.assumptions, ...bound.assumptions],
      unapplied: interpreted.unapplied,
      page: await readPage(db, orgId, bound.filter, cursors),
    };
  });
}
