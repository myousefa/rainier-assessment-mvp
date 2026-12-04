// Which organization a request acts for (design.md §7). Only the API key decides: never the
// request body, the sentence, or the model.

import { createHash } from "node:crypto";
import type { ApiKey } from "./env.ts";

/** The organization id for an `Authorization: Bearer <key>` header, or undefined. */
export type Authenticate = (authorization: string | undefined) => string | undefined;

export function authenticator(keys: readonly ApiKey[]): Authenticate {
  // Keys are looked up by digest, so how long a lookup takes says nothing about the key's text.
  const orgByDigest = new Map(keys.map(({ key, orgId }) => [digest(key), orgId]));
  return (authorization) => {
    const match = authorization?.match(/^Bearer +(\S+)$/i);
    return match?.[1] === undefined ? undefined : orgByDigest.get(digest(match[1]));
  };
}

function digest(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}
