/** An organization in the switcher: its name and its development API key. */
export type DevOrg = { name: string; key: string };

/**
 * Reads VITE_DEV_ORGS: "name:key" pairs, comma-separated, such as
 * "Alder Family Office:alder-dev-key,Birchwood Endowment:birchwood-dev-key".
 * Splits each pair at its last colon, so a name may contain one. Incomplete pairs are skipped.
 */
export function parseDevOrgs(raw: string): DevOrg[] {
  return raw.split(",").flatMap((pair) => {
    const colon = pair.lastIndexOf(":");
    if (colon < 0) return [];
    const name = pair.slice(0, colon).trim();
    const key = pair.slice(colon + 1).trim();
    return name && key ? [{ name, key }] : [];
  });
}
