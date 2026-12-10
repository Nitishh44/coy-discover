import {
  areDatabaseWritesPaused,
  DatabaseWritesPausedError,
  submitSwipe,
} from "@/lib/store";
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

function writesPausedResponse(): Response {
  return Response.json(
    { error: "Swipe submissions are temporarily paused." },
    {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": "60",
      },
    },
  );
}

export async function POST(request: Request): Promise<Response> {
  if (areDatabaseWritesPaused()) {
    return writesPausedResponse();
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

  try {
    const result = await submitSwipe(body.profileId, body.action);
    if (!result) {
      return Response.json({ error: "Profile not found." }, { status: 404 });
    }
    return Response.json(result, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    if (error instanceof DatabaseWritesPausedError) {
      return writesPausedResponse();
    }

    if (error instanceof Error && error.message === "PROFILE_ALREADY_SWIPED") {
      return Response.json(
        { error: "This profile has already been swiped on." },
        { status: 409 },
      );
    }

    console.error("POST /api/swipe failed", error);
    return Response.json({ error: "Unable to save this swipe." }, { status: 500 });
  }
}
