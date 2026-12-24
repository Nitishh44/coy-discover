import type { JobSwipeAction } from "@/generated/prisma/client";
import { checkSwipeLimit } from "@/lib/rate-limit";
import {
  NO_STORE_HEADERS,
  asOptionalString,
  handleRoleSwipeError,
  jsonNoStore,
  readJsonObject,
  resolveCandidateFromRequest,
} from "@/lib/roleswipe/request-context";
import { submitJobSwipe, undoLastJobSwipe } from "@/lib/roleswipe/service";

async function enforceSwipeRateLimit(
  actorId: string,
): Promise<Response | null> {
  try {
    const limit = await checkSwipeLimit(actorId);
    if (!limit.allowed) {
      return Response.json(
        { error: "Too many swipe requests. Please slow down and try again." },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            "Retry-After": String(limit.retryAfterSeconds),
          },
        },
      );
    }
    return null;
  } catch {
    return jsonNoStore(
      { error: "Rate limiter is temporarily unavailable. Please try again." },
      503,
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  const rateLimitResponse = await enforceSwipeRateLimit(resolved.value.actorId);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  const body = await readJsonObject(request);
  if (!body) {
    return jsonNoStore({ error: "Invalid JSON body." }, 400);
  }

  const jobId = asOptionalString(body.jobId)?.trim() ?? "";
  if (!jobId) {
    return jsonNoStore({ error: "jobId is required." }, 400);
  }

  const rawAction = asOptionalString(body.action)?.trim().toUpperCase();
  if (rawAction !== "SAVE" && rawAction !== "SKIP") {
    return jsonNoStore({ error: "action must be SAVE or SKIP." }, 400);
  }
  const action: JobSwipeAction = rawAction;

  const skipReason = asOptionalString(body.skipReason);

  try {
    const result = await submitJobSwipe(
      resolved.value.candidate.id,
      jobId,
      action,
      skipReason,
    );
    return jsonNoStore(result);
  } catch (error) {
    return handleRoleSwipeError("POST /api/roleswipe/swipe", error);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  const rateLimitResponse = await enforceSwipeRateLimit(resolved.value.actorId);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  try {
    const undone = await undoLastJobSwipe(resolved.value.candidate.id);
    if (!undone) {
      return jsonNoStore({ error: "No swipe to undo." }, 404);
    }
    return jsonNoStore(undone);
  } catch (error) {
    return handleRoleSwipeError("DELETE /api/roleswipe/swipe", error);
  }
}