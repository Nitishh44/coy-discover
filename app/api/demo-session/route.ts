import { createDemoSession } from "@/lib/db/discovery-service";
import {
  resolveDemoSessionFromRequest,
  serializeDemoSessionCookie,
} from "@/lib/db/request-identity";
import {
  DatabaseWritesPausedError,
  databaseWritesPausedResponse,
  isDatabaseWritesPaused,
} from "@/lib/db/write-pause";
import { checkDemoSessionCreationLimit } from "@/lib/rate-limit";
import { getTrustedClientIp } from "@/lib/request-ip";

const DEMO_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export async function POST(request: Request): Promise<Response> {
  if (isDatabaseWritesPaused()) {
    return databaseWritesPausedResponse();
  }

  let existingSession;
  try {
    existingSession = await resolveDemoSessionFromRequest(request);
  } catch (error) {
    console.error(
      "POST /api/demo-session session lookup failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    return Response.json(
      { error: "Unable to create a demo session." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }

  if (existingSession) {
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }

  const clientIp = getTrustedClientIp(request);
  if (!clientIp) {
    return Response.json(
      { error: "Unable to create a demo session right now." },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }

  let limit;
  try {
    limit = await checkDemoSessionCreationLimit(clientIp);
  } catch {
    return Response.json(
      { error: "Unable to create a demo session right now." },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many session requests. Please try again later." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store, max-age=0",
          "Retry-After": String(limit.retryAfterSeconds),
        },
      },
    );
  }

  try {
    const expiresAt = new Date(Date.now() + DEMO_SESSION_TTL_MS);
    const session = await createDemoSession(expiresAt);
    return new Response(null, {
      status: 204,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "Set-Cookie": serializeDemoSessionCookie(
          session.token,
          session.expiresAt,
          process.env.NODE_ENV === "production",
        ),
      },
    });
  } catch (error) {
    if (error instanceof DatabaseWritesPausedError) {
      return databaseWritesPausedResponse();
    }

    console.error(
      "POST /api/demo-session failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    return Response.json(
      { error: "Unable to create a demo session." },
      {
        status: 500,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }
}
