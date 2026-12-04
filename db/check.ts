// The database's test. Logs in as the API's role and runs every query the way the API will
// (data-model.md §5.5), then checks tenant isolation and the golden answers in data-model.md §2,
// read as chosen in design.md §9. Run it with `bun run db:check`: it needs the database, so its
// name keeps it out of a plain `bun test`. Tests in a file run in order.

import { afterAll, expect, test } from "bun:test";
import { SQL, type TransactionSQL } from "bun";

const ALDER = "0c337ce6-e04d-4c56-9974-92230a99c8c3";
const BIRCHWOOD = "859fe279-b298-4f14-ba99-7bc4d2c6d280";

// One connection, so the "reused connection" check really reuses the one an org was set on.
const app = new SQL(requireEnv("DATABASE_URL"), { max: 1 });
// The superuser skips row-level security, so the only thing that can stop its insert is the key.
const admin = new SQL(requireEnv("ADMIN_DATABASE_URL"), { max: 1 });
afterAll(() => Promise.all([app.close(), admin.close()]));

type Tx = TransactionSQL;

function requireEnv(name: string): string {
  const value = Bun.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env.`);
  return value;
}

/** The per-request pattern: read-only, query role, org as a transaction-local setting. */
function asOrg<T>(orgId: string, query: (tx: Tx) => Promise<T>) {
  return app.begin("read only", async (tx) => {
    await tx`SET LOCAL ROLE rainier_query`;
    await tx`SELECT set_config('app.org_id', ${orgId}, true)`;
    await tx`SET LOCAL statement_timeout = '3s'`;
    return query(tx);
  });
}

/** The same transaction with the org step left out. */
function withoutOrg() {
  return app.begin("read only", async (tx) => {
    await tx`SET LOCAL ROLE rainier_query`;
    return tx`SELECT count(*) FROM funds`;
  });
}

/** The same transaction with the role step left out. */
function withoutRole() {
  return app.begin("read only", async (tx) => {
    await tx`SELECT set_config('app.org_id', ${ALDER}, true)`;
    return tx`SELECT count(*) FROM funds`;
  });
}

async function count(rows: Promise<{ n: number }[]>): Promise<number> {
  return (await rows)[0]?.n ?? 0;
}

async function names(rows: Promise<{ name: string }[]>): Promise<string[]> {
  return (await rows).map((row) => row.name);
}

/** The resolver's exact-name step (data-model.md §5.4): one match, or none. */
async function findOne(rows: Promise<{ id: string }[]>): Promise<string | undefined> {
  const found = await rows;
  if (found.length > 1) throw new Error(`ambiguous name: ${found.length} matches`);
  return found[0]?.id;
}

// Every relation with an organization_id column, read from the catalog so that one a later
// migration adds is checked too. Views included: they must not widen what the role sees. A
// materialized view can't have row-level security, so a tenant one is never protected.
const tenantRelations: { name: string; isProtected: boolean }[] = await admin`
  SELECT c.relname AS name,
         CASE WHEN c.relkind = 'v'
              THEN 'security_invoker=true' = ANY (coalesce(c.reloptions, '{}'))
              ELSE c.relrowsecurity AND c.relforcerowsecurity
         END AS "isProtected"
  FROM pg_class c
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'organization_id'
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'v', 'm', 'p')
  ORDER BY c.relname`;

async function otherOrgsRows(tx: Tx, orgId: string): Promise<number> {
  let total = await count(tx`SELECT count(*)::int AS n FROM organizations WHERE id <> ${orgId}`);
  for (const { name } of tenantRelations) {
    total += await count(
      tx.unsafe(`SELECT count(*)::int AS n FROM ${name} WHERE organization_id <> $1`, [orgId]),
    );
  }
  return total;
}

/** An Alder watch on a Birchwood asset. Always rolled back. */
function insertCrossOrgWatch() {
  return admin.begin(async (tx) => {
    await tx`
      INSERT INTO watches (organization_id, id, asset_id, since_date)
      SELECT ${ALDER}, gen_random_uuid(), id, current_date
      FROM assets WHERE organization_id = ${BIRCHWOOD} LIMIT 1`;
    throw new Error("cross-org insert was accepted");
  });
}

// No query below filters by organization: row-level security alone scopes each answer.
const golden: {
  sentence: string;
  expected: [unknown, unknown];
  query: (tx: Tx) => Promise<unknown>;
}[] = [
  {
    sentence: "Q1 Credit funds raising capital in Europe",
    expected: [4, 1],
    // Europe-mandate funds only; global funds don't count (design.md §9.3).
    query: (tx) =>
      count(tx`
        SELECT count(*)::int AS n FROM funds
        WHERE strategy = 'credit' AND status = 'raising' AND geography = 'europe'`),
  },
  {
    sentence: "Q2 Software companies we first invested in during 2022",
    expected: [12, 22],
    query: (tx) =>
      count(tx`
        SELECT count(*)::int AS n
        FROM assets a JOIN asset_metrics m ON m.asset_id = a.id
        WHERE a.kind = 'company' AND a.sector = 'software'
          AND m.first_investment_date >= '2022-01-01' AND m.first_investment_date < '2023-01-01'`),
  },
  {
    sentence: "Q3 Funds from Kestrel Partners with a net IRR of at least 15%",
    expected: [["Kestrel Growth Fund I", "Kestrel Growth Fund II"], ["Kestrel Growth Fund IV"]],
    query: async (tx) => {
      const firm = await findOne(
        tx`SELECT id FROM firms WHERE name_norm = normalize_name('Kestrel Partners')`,
      );
      if (!firm) return "not found";
      return names(tx`
        SELECT name FROM funds WHERE manager_firm_id = ${firm} AND net_irr >= 15 ORDER BY name`);
    },
  },
  {
    sentence: "Q4 Real estate assets valued below cost",
    expected: [123, 118],
    // Strategy real_estate, so real-estate loans count too (design.md §9.2).
    query: (tx) =>
      count(tx`
        SELECT count(*)::int AS n
        FROM assets a JOIN asset_metrics m ON m.asset_id = a.id
        WHERE a.strategy = 'real_estate' AND m.multiple_of_cost < 1`),
  },
  {
    sentence: "Q5 Assets we hold through Alder Holdings not valued since March",
    expected: [18, "not found"],
    query: async (tx) => {
      const vehicle = await findOne(tx`
        SELECT id FROM legal_entities
        WHERE is_vehicle AND name_norm = normalize_name('Alder Holdings')`);
      if (!vehicle) return "not found";
      // No mark after 31 March 2026 (design.md §9.1), on the same holding that goes through the
      // vehicle. A holding never valued counts.
      return count(tx`
        SELECT count(*)::int AS n FROM assets a
        WHERE EXISTS (
          SELECT 1 FROM holding_metrics hm
          WHERE hm.asset_id = a.id AND hm.vehicle_id = ${vehicle} AND hm.is_active
            AND (hm.latest_mark_date IS NULL OR hm.latest_mark_date < '2026-04-01'))`);
    },
  },
  {
    sentence: "Q6 Trusts that hold a stake in Acme Robotics",
    expected: [["Alder Family Trust"], ["Birchwood Pooled Trust"]],
    query: async (tx) => {
      const asset = await findOne(
        tx`SELECT id FROM assets WHERE name_norm = normalize_name('Acme Robotics')`,
      );
      if (!asset) return "not found";
      return names(tx`
        SELECT v.name FROM legal_entities v
        WHERE v.is_vehicle AND v.legal_form = 'trust'
          AND EXISTS (
            SELECT 1 FROM holdings h
            WHERE h.vehicle_id = v.id AND h.asset_id = ${asset} AND h.exit_date IS NULL)
        ORDER BY v.name`);
    },
  },
  {
    sentence: "Q7 Founders of companies in our portfolio",
    expected: [1247, 1253],
    query: (tx) =>
      count(tx`
        SELECT count(*)::int AS n FROM people p
        WHERE EXISTS (
          SELECT 1
          FROM person_relationships r
          JOIN assets a ON a.id = r.asset_id
          JOIN asset_metrics m ON m.asset_id = a.id
          WHERE r.person_id = p.id AND r.kind = 'founded' AND a.kind = 'company' AND m.is_held)`),
  },
  {
    sentence: "Q8 Firms that manage more than one buyout fund",
    expected: [44, 56],
    // Closed funds count: a firm still manages a fund after it closes (design.md §9.4).
    query: (tx) =>
      count(tx`
        SELECT count(*)::int AS n FROM firms f
        WHERE (SELECT count(*) FROM funds WHERE manager_firm_id = f.id AND strategy = 'buyout') > 1`),
  },
];

// The first test needs a connection that has never had an org set.
test("No org set, fresh connection: query fails", async () => {
  // unrecognized configuration parameter
  await expect(withoutOrg()).rejects.toMatchObject({ errno: "42704" });
});

test("No role set: the login role alone can't read", async () => {
  // insufficient_privilege: NOINHERIT leaves rainier_query's grants off until SET ROLE
  await expect(withoutRole()).rejects.toMatchObject({ errno: "42501" });
});

test("App role: not superuser, no BYPASSRLS, owns nothing", async () => {
  const [role] = await app`
    SELECT rolsuper, rolbypassrls,
           (SELECT count(*)::int FROM pg_class WHERE relowner = r.oid) AS owned
    FROM pg_roles r WHERE rolname = current_user`;
  expect(role).toEqual({ rolsuper: false, rolbypassrls: false, owned: 0 });
});

test("Tenant tables force row-level security; tenant views are security_invoker", () => {
  expect(tenantRelations.length).toBeGreaterThan(0);
  const unprotected = tenantRelations.filter((relation) => !relation.isProtected);
  expect(unprotected.map((relation) => relation.name)).toEqual([]);
});

test("Alder sees no other organization's rows", async () => {
  expect(await asOrg(ALDER, (tx) => otherOrgsRows(tx, ALDER))).toBe(0);
});

test("Birchwood sees no other organization's rows", async () => {
  expect(await asOrg(BIRCHWOOD, (tx) => otherOrgsRows(tx, BIRCHWOOD))).toBe(0);
});

test("No org set, reused connection: query fails", async () => {
  // invalid input syntax for type uuid: ""
  await expect(withoutOrg()).rejects.toMatchObject({ errno: "22P02" });
});

test("Cross-org foreign key insert is rejected", async () => {
  // foreign_key_violation
  await expect(insertCrossOrgWatch()).rejects.toMatchObject({ errno: "23503" });
});

for (const { sentence, expected, query } of golden) {
  test(sentence, async () => {
    expect([await asOrg(ALDER, query), await asOrg(BIRCHWOOD, query)]).toEqual(expected);
  });
}
