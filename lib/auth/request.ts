import {
  DatabaseWritesPausedError,
  databaseWritesPausedResponse,
} from "@/lib/db/write-pause";
import { RateLimitUnavailableError } from "@/lib/rate-limit";
import { getAuthSessionToken } from "./cookies";
import {
  AuthError,
  findAuthSession,
  type AuthSessionLookup,
} from "./service";

export const AUTH_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
} as const;

export function jsonNoStore(
  data: unknown,
  status = 200,
  setCookies: string[] = [],
): Response {
  const headers = new Headers(AUTH_NO_STORE_HEADERS);
  for (const cookie of setCookies) {
    headers.append("Set-Cookie", cookie);
  }
  return Response.json(data, { status, headers });
}

export function rateLimitResponse(retryAfterSeconds: number): Response {
  const safeRetryAfter = Math.max(1, Math.ceil(retryAfterSeconds));
  return Response.json(
    {
      error: "Too many requests. Please wait a moment and try again.",
      code: "RATE_LIMITED",
      retryAfterSeconds: safeRetryAfter,
    },
    {
      status: 429,
      headers: {
        ...AUTH_NO_STORE_HEADERS,
        "Retry-After": String(safeRetryAfter),
      },
    },
  );
}

export function handleAuthError(context: string, error: unknown): Response {
  if (error instanceof DatabaseWritesPausedError) {
    return databaseWritesPausedResponse();
  }

  if (error instanceof RateLimitUnavailableError) {
    return jsonNoStore(
      {
        error: "Service temporarily unavailable. Please try again shortly.",
        code: "RATE_LIMIT_UNAVAILABLE",
      },
      503,
    );
  }

  if (error instanceof AuthError) {
    return jsonNoStore(
      { error: error.message, code: error.code },
      error.status,
    );
  }

  console.error(
    `${context} failed`,
    error instanceof Error ? error.name : "UnknownError",
  );
  return jsonNoStore(
    { error: "Something went wrong. Please try again." },
    500,
  );
}

export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return null;
    }
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function resolveAuthSessionFromRequest(
  request: Request,
): Promise<AuthSessionLookup | null> {
  const token = getAuthSessionToken(request);
  return token ? findAuthSession(token) : null;
}