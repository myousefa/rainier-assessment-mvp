// The typed client for the HTTP API (docs/api.md). Every call sends one organization's key as a
// Bearer token: the API takes the organization from the key, never from the request body.
import type {
  CatalogResponse,
  ErrorCode,
  ErrorResponse,
  MeResponse,
  RecordsRequest,
  RecordsResponse,
  SearchRequest,
  SearchResponse,
} from "@app/shared";

/** Plain functions that don't depend on `this`, so components can pass `api.catalog` around. */
export type Api = {
  me: () => Promise<MeResponse>;
  catalog: () => Promise<CatalogResponse>;
  search: (request: SearchRequest) => Promise<SearchResponse>;
  records: (request: RecordsRequest) => Promise<RecordsResponse>;
};

/** A failed call. The message is ready to show on the page. */
export class ApiError extends Error {
  /** The API's error code, or `network_error` when no usable response arrived. */
  readonly code: ErrorCode | "network_error";

  constructor(code: ErrorCode | "network_error", message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}

export function createApi(apiKey: string): Api {
  return {
    me: () => request(apiKey, "GET", "/api/me"),
    catalog: () => request(apiKey, "GET", "/api/catalog"),
    search: (body) => request(apiKey, "POST", "/api/search", body),
    records: (body) => request(apiKey, "POST", "/api/records", body),
  };
}

/** Anything a call threw, as an ApiError. */
export function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError("internal", "Something went wrong.");
}

/** The text the page shows for anything a call threw. */
export function errorMessage(error: unknown): string {
  return toApiError(error).message;
}

// Successful bodies are not re-validated here: they are typed by the same shared contract the API
// is built against.
async function request<T>(
  apiKey: string,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("network_error", "Could not reach the API.");
  }

  const payload: unknown = await response.json().catch(() => undefined);
  if (response.ok && payload !== undefined) return payload as T;
  if (isErrorResponse(payload)) throw new ApiError(payload.error.code, payload.error.message);
  // No JSON at all: in development, usually the proxy answering for an API that isn't running.
  throw new ApiError("network_error", `No usable response from the API (HTTP ${response.status}).`);
}

function isErrorResponse(payload: unknown): payload is ErrorResponse {
  if (typeof payload !== "object" || payload === null || !("error" in payload)) return false;
  const { error } = payload as { error: unknown };
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    "message" in error &&
    typeof error.message === "string"
  );
}
