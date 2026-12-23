import { submitSwipe } from "@/lib/db/discovery-service";
import { DiscoveryServiceError } from "@/lib/db/errors";
import { resolveDemoSessionFromRequest } from "@/lib/db/request-identity";
import {
  DatabaseWritesPausedError,
  databaseWritesPausedResponse,
  isDatabaseWritesPaused,
} from "@/lib/db/write-pause";
import { checkSwipeLimit } from "@/lib/rate-limit";
import type { SwipeAction } from "@/lib/types";

type SwipeRequest = {
  profileId: string;
  action: SwipeAction;
};

function isSwipeRequest(value: unknown): value is SwipeRequest {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as { profileId?: unknown; action?: unknown };
  return (
    typeof candidate.profileId === "string" &&
    candidate.profileId.length > 0 &&
    candidate.profileId.length <= 100 &&
    (candidate.action === "like" || candidate.action === "pass")
  );
}

export async function POST(request: Request): Promise<Response> {
  if (isDatabaseWritesPaused()) {
    return databaseWritesPausedResponse();
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (!isSwipeRequest(body)) {
    return Response.json(
      { error: "Provide a profileId and an action of 'like' or 'pass'." },
      { status: 400 },
    );
  }

  let session;
  try {
    session = await resolveDemoSessionFromRequest(request);
  } catch (error) {
    console.error(
      "POST /api/swipe session lookup failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    return Response.json(
      { error: "Unable to validate the demo session." },
      { status: 500 },
    );
  }

  if (!session) {
    return Response.json({ error: "A valid demo session is required." }, { status: 401 });
  }

  let limit;
  try {
    limit = await checkSwipeLimit(session.actorId);
  } catch {
    return Response.json(
      { error: "Swipes are temporarily unavailable." },
      { status: 503 },
    );
  }
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many swipes. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      },
    );
  }

  try {
    const result = await submitSwipe(session.actorId, body.profileId, body.action, {
      skipActorCheck: true,
    });
    return Response.json(result, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    if (error instanceof DatabaseWritesPausedError) {
      return databaseWritesPausedResponse();
    }

    if (error instanceof DiscoveryServiceError) {
      switch (error.code) {
        case "PROFILE_ALREADY_SWIPED":
          return Response.json(
            { error: "This profile has already been swiped on." },
            { status: 409 },
          );
        case "PROFILE_NOT_DISCOVERABLE":
          return Response.json({ error: "Profile not found." }, { status: 404 });
        case "SELF_SWIPE":
          return Response.json(
            { error: "You cannot swipe on your own profile." },
            { status: 400 },
          );
        case "INVALID_SWIPE_ACTION":
          return Response.json(
            { error: "Provide a profileId and an action of 'like' or 'pass'." },
            { status: 400 },
          );
        case "ACTOR_NOT_FOUND":
        case "DEMO_SESSION_EXPIRED":
          return Response.json(
            { error: "A valid demo session is required." },
            { status: 401 },
          );
        default:
          break;
      }
    }

    console.error("POST /api/swipe failed", error);
    return Response.json({ error: "Unable to save this swipe." }, { status: 500 });
  }
}