// Errors the caller can act on, sent as ErrorResponse (docs/api.md).

import type { ErrorCode, ErrorResponse } from "@app/shared";

export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** 422: the request can't be used as sent. */
export function badRequest(message: string): ApiError {
  return new ApiError(422, "bad_request", message);
}

export function errorBody(code: ErrorCode, message: string): ErrorResponse {
  return { error: { code, message } };
}
