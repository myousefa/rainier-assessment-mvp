import type { MeResponse } from "@app/shared";
import { type OrgDb, sql } from "./index.ts";

/**
 * The caller's organization, and the date its relative dates count from: its data's as-of
 * date, or today when its data is live (design.md §9). Today is the database's, the same
 * date the metrics views convert currencies on.
 */
export async function readOrganization(db: OrgDb, orgId: string): Promise<MeResponse> {
  const [row] = await db.query<{ id: string; name: string; reference_date: string }>(sql`
    SELECT id, name, coalesce(data_as_of, current_date) AS reference_date
    FROM organizations WHERE id = ${orgId}`);
  if (!row) throw new Error("The API key's organization is not in the database");
  return { organization: { id: row.id, name: row.name }, referenceDate: row.reference_date };
}
