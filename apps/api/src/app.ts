// The HTTP API (docs/api.md) as a Fastify plugin, registered under /api. Every route but
// /health needs an API key, and the key alone decides the organization (design.md §7).
// Every error leaves as an ErrorResponse; an unexpected one says nothing about its cause.

import type { ErrorCode, ErrorResponse, MeResponse } from "@app/shared";
import type { FastifyError, FastifyPluginAsync } from "fastify";
import type { Authenticate } from "./auth.ts";
import { type Pool, QueryTimeoutError, withOrg } from "./db/index.ts";
import { readOrganization } from "./db/organization.ts";
import { type ModelClient, ModelUnavailableError } from "./model/index.ts";
import { catalog } from "./registry/catalog.ts";

export type ApiDeps = { pool: Pool; authenticate: Authenticate; model: ModelClient };

declare module "fastify" {
  interface FastifyRequest {
    /** The caller's organization, from its API key. Set on every route but /health. */
    orgId: string;
  }
}

/** An error the caller can act on, sent with its status and code. */
export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export const api: FastifyPluginAsync<ApiDeps> = async (app, { pool, authenticate }) => {
  app.setErrorHandler((error, request, reply) => {
    const known = asApiError(error);
    if (!known) request.log.error(error);
    const { statusCode, code, message } =
      known ?? new ApiError(500, "internal", "Something went wrong on our side.");
    return reply.code(statusCode).send(errorBody(code, message));
  });
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(errorBody("bad_request", "There is no such endpoint.")),
  );

  // A plain query with no organization: it reads no tenant data.
  app.get("/health", async (request, reply) => {
    try {
      await pool.query("SELECT 1");
      return { status: "ok" };
    } catch (error) {
      request.log.error(error);
      return reply.code(503).send(errorBody("internal", "The database is unreachable."));
    }
  });

  await app.register(async (authed) => {
    authed.decorateRequest("orgId", "");
    authed.addHook("onRequest", async (request) => {
      const orgId = authenticate(request.headers.authorization);
      if (!orgId) throw new ApiError(401, "unauthorized", "A valid API key is required.");
      request.orgId = orgId;
    });

    authed.get(
      "/me",
      (request): Promise<MeResponse> =>
        withOrg(pool, request.orgId, (db) => readOrganization(db, request.orgId)),
    );

    const catalogResponse = catalog();
    authed.get("/catalog", async () => catalogResponse);
  });
};

function asApiError(error: unknown): ApiError | undefined {
  if (error instanceof ApiError) return error;
  if (error instanceof QueryTimeoutError) {
    return new ApiError(503, "query_timeout", "The query ran longer than 3 seconds.");
  }
  if (error instanceof ModelUnavailableError) {
    return new ApiError(503, "model_unavailable", "The model didn't answer. Try again shortly.");
  }
  // Fastify's own rejections: a body that isn't JSON, a wrong content type, a body too large.
  if (isClientError(error)) {
    return new ApiError(422, "bad_request", "The request body is malformed.");
  }
  return undefined;
}

function isClientError(error: unknown): boolean {
  const status = (error as Partial<FastifyError> | null)?.statusCode;
  return status !== undefined && status >= 400 && status < 500;
}

export function errorBody(code: ErrorCode, message: string): ErrorResponse {
  return { error: { code, message } };
}
