// The database's test. Logs in as the API's role and runs every query the way the API will
// (data-model.md §5.5), then checks tenant isolation and the golden answers in data-model.md §2,
// read as chosen in design.md §9. Prints PASS or FAIL per check; exits 1 if any fail.
import { SQL, type TransactionSQL } from "bun";

const ALDER = "0c337ce6-e04d-4c56-9974-92230a99c8c3";
const BIRCHWOOD = "859fe279-b298-4f14-ba99-7bc4d2c6d280";

// One connection, so the "reused connection" check really reuses the one an org was set on.
const app = new SQL(requireEnv("DATABASE_URL"), { max: 1 });
// The superuser skips row-level security, so the only thing that can stop its insert is the key.
const admin = new SQL(requireEnv("ADMIN_DATABASE_URL"), { max: 1 });

type Tx = TransactionSQL;
type Check = { name: string; expected: unknown; actual: () => Promise<unknown> };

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

/** Resolves to the SQLSTATE the query failed with, or "no error". */
async function errorCode(query: Promise<unknown>): Promise<string> {
  try {
    await query;
    return "no error";
  } catch (error) {
    if (error instanceof SQL.PostgresError && error.errno) return error.errno;
    throw error;
  }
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

// Every relation an org can read. Views included: they must not widen what the role sees.
const TENANT_RELATIONS = [
  "firms",
  "funds",
  "legal_entities",
  "assets",
  "holdings",
  "valuations",
  "people",
  "person_relationships",
  "watches",
  "holding_metrics",
  "asset_metrics",
];

async function otherOrgsRows(tx: Tx, orgId: string): Promise<number> {
  let total = await count(tx`SELECT count(*)::int AS n FROM organizations WHERE id <> ${orgId}`);
  for (const relation of TENANT_RELATIONS) {
    total += await count(
      tx.unsafe(`SELECT count(*)::int AS n FROM ${relation} WHERE organization_id <> $1`, [orgId]),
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

async function appRoleProblems(): Promise<string[]> {
  const [role] = await app`
    SELECT rolsuper, rolbypassrls,
           (SELECT count(*)::int FROM pg_class WHERE relowner = r.oid) AS owned
    FROM pg_roles r WHERE rolname = current_user`;
  const problems: string[] = [];
  if (role.rolsuper) problems.push("superuser");
  if (role.rolbypassrls) problems.push("bypassrls");
  if (role.owned > 0) problems.push(`owns ${role.owned} relations`);
  return problems;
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

// Order matters: the first check needs a connection that has never had an org set.
const checks: Check[] = [
  {
    name: "No org set, fresh connection: query fails",
    expected: "42704", // unrecognized configuration parameter
    actual: () => errorCode(withoutOrg()),
  },
  {
    name: "App role: not superuser, no BYPASSRLS, owns nothing",
    expected: [],
    actual: appRoleProblems,
  },
  {
    name: "Alder sees no other organization's rows",
    expected: 0,
    actual: () => asOrg(ALDER, (tx) => otherOrgsRows(tx, ALDER)),
  },
  {
    name: "Birchwood sees no other organization's rows",
    expected: 0,
    actual: () => asOrg(BIRCHWOOD, (tx) => otherOrgsRows(tx, BIRCHWOOD)),
  },
  {
    name: "No org set, reused connection: query fails",
    expected: "22P02", // invalid input syntax for type uuid: ""
    actual: () => errorCode(withoutOrg()),
  },
  {
    name: "Cross-org foreign key insert is rejected",
    expected: "23503", // foreign_key_violation
    actual: () => errorCode(insertCrossOrgWatch()),
  },
  ...golden.map(({ sentence, expected, query }) => ({
    name: sentence,
    expected,
    actual: async () => [await asOrg(ALDER, query), await asOrg(BIRCHWOOD, query)],
  })),
];

function show(value: unknown): string {
  if (!Array.isArray(value)) return String(value);
  if (value.length === 0) return "none";
  return value.map((item) => (Array.isArray(item) ? item.join(", ") : String(item))).join(" | ");
}

const width = Math.max(...checks.map((check) => check.name.length));
let failures = 0;
for (const check of checks) {
  let actual: unknown;
  try {
    actual = await check.actual();
  } catch (error) {
    actual = `error: ${error instanceof Error ? error.message : error}`;
  }
  const pass = Bun.deepEquals(actual, check.expected);
  if (!pass) failures++;
  const detail = pass ? show(actual) : `${show(actual)}  (expected ${show(check.expected)})`;
  console.log(`${pass ? "PASS" : "FAIL"}  ${check.name.padEnd(width)}  ${detail}`);
}
console.log(`\n${checks.length - failures} of ${checks.length} checks passed`);

await Promise.all([app.close(), admin.close()]);
process.exit(failures === 0 ? 0 : 1);
