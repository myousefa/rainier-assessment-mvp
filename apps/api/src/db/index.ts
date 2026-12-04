// The database. The API logs in as a role that owns nothing and can read nothing until it
// takes the query role, and every read of an organization's records goes through `withOrg`,
// which sets that organization for one read-only transaction (data-model.md §5.5).

import pg from "pg";
import type { Sql } from "./sql.ts";

export { join, raw, Sql, sql } from "./sql.ts";

export type Pool = pg.Pool;

/**
 * Queries inside one organization's transaction. Rows only: nothing here commits or ends it.
 * `orgId` is the organization the transaction is set to, so every explicit
 * `organization_id = …` predicate uses the same one row-level security does.
 */
export type OrgDb = {
  orgId: string;
  query<Row extends pg.QueryResultRow>(query: Sql): Promise<Row[]>;
};

/** The database ran a query past the 3-second statement timeout. */
export class QueryTimeoutError extends Error {
  override name = "QueryTimeoutError";
}

const QUERY_CANCELED = "57014";

export function createPool(connectionString: string): Pool {
  // A date stays the ISO text Postgres sends. As a JS Date it would shift with the time zone.
  const types = new pg.TypeOverrides();
  types.setTypeParser(pg.types.builtins.DATE, (text: string) => text);
  return new pg.Pool({ connectionString, types });
}

/**
 * Runs `work` in a read-only transaction as the query role, with the organization set for
 * row-level security and a 3-second statement timeout. Throws QueryTimeoutError on a timeout.
 */
export async function withOrg<T>(
  pool: Pool,
  orgId: string,
  work: (db: OrgDb) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  // A connection that can't roll back is in an unknown state, so it is closed, not reused.
  let broken: Error | undefined;
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL ROLE rainier_query");
    await client.query("SELECT set_config('app.org_id', $1, true)", [orgId]);
    await client.query("SET LOCAL statement_timeout = '3s'");
    const result = await work({
      orgId,
      query: async (query) => (await client.query(query.toQuery())).rows,
    });
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((rollbackError: Error) => {
      broken = rollbackError;
    });
    throw isTimeout(error) ? new QueryTimeoutError("The query ran longer than 3 seconds.") : error;
  } finally {
    client.release(broken);
  }
}

function isTimeout(error: unknown): boolean {
  return error instanceof pg.DatabaseError && error.code === QUERY_CANCELED;
}
