import { resolveAuthSessionFromRequest } from "@/lib/auth/request";
import { resolveDemoSessionFromRequest } from "@/lib/db/request-identity";
import {
  StorageUnavailableError,
  StorageValidationError,
} from "./blob-storage";
import { ResumeParseError } from "./resume-parser";
import {
  DatabaseWritesPausedError,
  databaseWritesPausedResponse,
} from "@/lib/db/write-pause";
import { RoleSwipeError } from "./errors";
import {
  ensureCandidateForDemoSession,
  ensureCandidateForUser,
} from "./service";
import type { CandidateProfileDTO } from "./types";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
} as const;

export type ResolvedCandidateContext = {
  userId: string | null;
  demoSessionId: string | null;
  actorId: string;
  candidate: CandidateProfileDTO;
};

export function jsonNoStore(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: NO_STORE_HEADERS,
  });
}

export function handleRoleSwipeError(
  context: string,
  error: unknown,
): Response {
  if (error instanceof DatabaseWritesPausedError) {
    return databaseWritesPausedResponse();
  }

  if (error instanceof RoleSwipeError) {
    const status =
      error.code === "CANDIDATE_NOT_FOUND" ||
      error.code === "JOB_NOT_FOUND" ||
      error.code === "SAVED_JOB_NOT_FOUND"
        ? 404
        : 400;
    return jsonNoStore({ error: error.message, code: error.code }, status);
  }
  if (error instanceof StorageValidationError) {
    return jsonNoStore({ error: error.message, code: "STORAGE_INVALID" }, 400);
  }

  if (error instanceof StorageUnavailableError) {
    return jsonNoStore(
      { error: error.message, code: "STORAGE_UNAVAILABLE" },
      503,
    );
  }

  if (error instanceof ResumeParseError) {
    return jsonNoStore({ error: error.message, code: error.code }, 400);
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

export async function resolveCandidateFromRequest(
  request: Request,
): Promise<
  | { ok: true; value: ResolvedCandidateContext }
  | { ok: false; response: Response }
> {
  try {
    const authSession = await resolveAuthSessionFromRequest(request);
    if (authSession) {
      const candidate = await ensureCandidateForUser(authSession.userId);
      return {
        ok: true,
        value: {
          userId: authSession.userId,
          demoSessionId: null,
          actorId: `user:${authSession.userId}`,
          candidate,
        },
      };
    }

    const session = await resolveDemoSessionFromRequest(request);
    if (!session) {
      return {
        ok: false,
        response: jsonNoStore(
          { error: "Session not found. Sign in or start a demo session first." },
          401,
        ),
      };
    }

    const candidate = await ensureCandidateForDemoSession(session.id);
    return {
      ok: true,
      value: {
        userId: null,
        demoSessionId: session.id,
        actorId: session.actorId,
        candidate,
      },
    };
  } catch (error) {
    return {
      ok: false,
      response: handleRoleSwipeError("resolveCandidateFromRequest", error),
    };
  }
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

export function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function asOptionalStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  return value.filter((item): item is string => typeof item === "string");
}