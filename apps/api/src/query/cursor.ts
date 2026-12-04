// Page cursors (docs/api.md). A cursor carries the last row's sort values, signed with HMAC
// over the organization and the whole filter, so paging can't resume at a position taken
// from another organization's or another filter's query.

import { createHmac, timingSafeEqual } from "node:crypto";
import type { BoundFilter } from "@app/shared";
import type { SortKeys } from "./page.ts";

export type Cursors = {
  sign(orgId: string, filter: BoundFilter, keys: SortKeys): string;
  /** The sort values, or undefined when the cursor wasn't made for this organization and filter. */
  read(orgId: string, filter: BoundFilter, cursor: string): SortKeys | undefined;
};

export function cursors(secret: string): Cursors {
  const mac = (orgId: string, filter: BoundFilter, payload: string) =>
    createHmac("sha256", secret)
      .update(JSON.stringify([orgId, canonical(filter), payload]))
      .digest("base64url");

  return {
    sign(orgId, filter, keys) {
      const payload = Buffer.from(JSON.stringify(keys)).toString("base64url");
      return `${payload}.${mac(orgId, filter, payload)}`;
    },
    read(orgId, filter, cursor) {
      const [payload = "", signature = "", ...extra] = cursor.split(".");
      if (extra.length > 0) return undefined;
      const expected = Buffer.from(mac(orgId, filter, payload));
      const given = Buffer.from(signature);
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) return undefined;
      const keys: unknown = JSON.parse(Buffer.from(payload, "base64url").toString());
      return Array.isArray(keys) ? keys : undefined;
    },
  };
}

/**
 * The filter as one string that doesn't depend on how it was written: keys in order, and no
 * sort the same as an empty one. The page sends back the filter it was given, but a JSON
 * round trip may reorder keys.
 */
function canonical({ entity, where, sort }: BoundFilter): string {
  return stableJson({ entity, where: where ?? null, sort: sort ?? [] });
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value);
}
