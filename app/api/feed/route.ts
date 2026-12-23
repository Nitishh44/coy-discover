import { getDiscoveryFeed } from "@/lib/db/discovery-service";
import { DiscoveryServiceError } from "@/lib/db/errors";
import { resolveDemoSessionFromRequest } from "@/lib/db/request-identity";

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await resolveDemoSessionFromRequest(request);
    if (!session) {
      return Response.json(
        { error: "A valid demo session is required." },
        { status: 401, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    return Response.json(await getDiscoveryFeed(session.actorId), {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    if (
      error instanceof DiscoveryServiceError &&
      (error.code === "ACTOR_NOT_FOUND" || error.code === "DEMO_SESSION_EXPIRED")
    ) {
      return Response.json(
        { error: "A valid demo session is required." },
        { status: 401, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    console.error(
      "GET /api/feed failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    return Response.json(
  { error: "Unable to load the discovery feed." },
  {
    status: 500,
    headers: { "Cache-Control": "no-store, max-age=0" },
  },
);
  }
}
