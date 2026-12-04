// POST /api/records: a bound filter to records, with no model call (docs/api.md). The page
// uses it for the next page, for filters the user edited, and for browsing a tab.

import type { BoundFilter, RecordsResponse } from "@app/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { badRequest } from "../api-error.ts";
import { type Pool, withOrg } from "../db/index.ts";
import { checkBoundFields } from "../filter/check-fields.ts";
import { type CheckError, formatCheckError } from "../filter/errors.ts";
import { parseBoundFilter } from "../filter/parse.ts";
import { rereadRecords } from "../names/records.ts";
import type { Cursors } from "../query/cursor.ts";
import { interpretation } from "../query/interpretation.ts";
import { readPage } from "../query/page.ts";

const recordsRequest = z.strictObject({
  filter: z.unknown(),
  cursor: z.string().nullable().optional(),
});

export function recordsRoute(
  app: FastifyInstance,
  { pool, cursors }: { pool: Pool; cursors: Cursors },
): void {
  app.post("/records", async (request): Promise<RecordsResponse> => {
    const body = recordsRequest.safeParse(request.body);
    if (!body.success) throw badRequest('The body must be {"filter": {…}, "cursor"?: "…"}.');
    const { orgId } = request;
    const checked = checkedFilter(body.data.filter);

    return withOrg(pool, orgId, async (db) => {
      const reread = await rereadRecords(db, orgId, checked);
      if (!reread.ok) {
        throw badRequest(
          `No record of the field's type has the id ${reread.unknownIds.join(", ")}.`,
        );
      }
      const { filter } = reread;
      const { cursor } = body.data;
      const after = cursor ? cursors.read(orgId, filter, cursor) : undefined;
      if (cursor && !after) throw badRequest("The cursor belongs to a different filter.");
      return {
        interpretation: interpretation(filter),
        page: await readPage(db, orgId, filter, cursors, after),
      };
    });
  });
}

/** The same field-list checks as a model's draft; the sentence checks need a sentence. */
function checkedFilter(json: unknown): BoundFilter {
  const parsed = parseBoundFilter(json);
  const checked = parsed.ok ? checkBoundFields(parsed.value) : parsed;
  if (!checked.ok) throw badRequest(`The filter can't be used. ${describe(checked.errors)}`);
  return checked.value;
}

function describe(errors: CheckError[]): string {
  return errors.map(formatCheckError).join(" ");
}
