// Turning untrusted JSON into a typed filter: size limits first, then shape.
// What the fields mean is checked afterwards, against the registry (check-fields.ts).

import type { BoundFilter, FilterDraft } from "@app/shared";
import type { z } from "zod";
import { type CheckError, type CheckResult, checkError } from "./errors.ts";
import { checkLimits } from "./limits.ts";
import { boundFilterSchema, filterDraftSchema } from "./schema.ts";

export function parseFilterDraft(json: unknown): CheckResult<FilterDraft> {
  return parse(filterDraftSchema, json);
}

export function parseBoundFilter(json: unknown): CheckResult<BoundFilter> {
  return parse(boundFilterSchema, json);
}

function parse<T>(schema: z.ZodType<T>, json: unknown): CheckResult<T> {
  const where = typeof json === "object" && json !== null && "where" in json ? json.where : null;
  const limitErrors = checkLimits(where);
  if (limitErrors.length > 0) return { ok: false, errors: limitErrors };

  const parsed = schema.safeParse(json);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, errors: shapeErrors(parsed.error.issues) };
}

function shapeErrors(issues: readonly z.core.$ZodIssue[], base: PropertyKey[] = []): CheckError[] {
  return issues.flatMap((issue) => {
    const path = [...base, ...issue.path];
    // A where node may take one of several shapes, and Zod reports why each one failed.
    // The shape with the fewest problems is the one that was meant.
    if (issue.code === "invalid_union" && issue.errors.length > 0) {
      const closest = issue.errors.reduce((best, next) =>
        next.length < best.length ? next : best,
      );
      return shapeErrors(closest, path);
    }
    return [checkError("shape", formatPath(path), issue.message)];
  });
}

/** ["where", "and", 0, "value"] → "where.and[0].value" */
function formatPath(path: readonly PropertyKey[]): string {
  const text = path.reduce<string>((out, key) => {
    if (typeof key === "number") return `${out}[${key}]`;
    return out ? `${out}.${String(key)}` : String(key);
  }, "");
  return text || "filter";
}
