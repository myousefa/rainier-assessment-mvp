// What a check found wrong with a filter. Each error names the exact place in the filter,
// because the list is sent back to the model in the repair message (docs/design.md §4).

export type CheckErrorCode =
  | "shape" // not the filter's JSON shape
  | "limit" // over the size limits
  | "field" // unknown field, or not filterable or sortable
  | "relation" // unknown relation
  | "op" // operator doesn't suit the field's type
  | "value" // missing, extra, or malformed value
  | "enum" // value not in the field's list
  | "ref" // mention reference that doesn't resolve, or a mention never used
  | "unapplied" // unapplied phrase marked in the wrong place, more than once, or not at all
  | "number" // number not written in the sentence
  | "name" // mention text not written in the sentence
  | "comparison"; // comparison with no known wording beside its number

export type CheckError = { code: CheckErrorCode; path: string; message: string };

export type CheckResult<T> = { ok: true; value: T } | { ok: false; errors: CheckError[] };

export function checkError(code: CheckErrorCode, path: string, message: string): CheckError {
  return { code, path, message };
}

/** `[enum] at where.and[0].value: "realestate" is not a strategy. …` */
export function formatCheckError(error: CheckError): string {
  return `[${error.code}] at ${error.path}: ${error.message}`;
}
