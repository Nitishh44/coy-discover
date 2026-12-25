import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  submitSwipe: vi.fn(),
  resolveDemoSessionFromRequest: vi.fn(),
  checkSwipeLimit: vi.fn(),
}));
vi.mock("@/lib/db/discovery-service", () => ({ submitSwipe: mocks.submitSwipe }));
vi.mock("@/lib/db/request-identity", () => ({
  resolveDemoSessionFromRequest: mocks.resolveDemoSessionFromRequest,
}));
vi.mock("@/lib/rate-limit", () => ({
  checkSwipeLimit: mocks.checkSwipeLimit,
}));

import { POST } from "./route";
import { DiscoveryServiceError } from "@/lib/db/errors";

const session = { id: "session-1", actorId: "actor-1", expiresAt: new Date() };
const allowed = { allowed: true, retryAfterSeconds: 0 };

function request(body: string, cookie = `coy-discover-demo=${"a".repeat(43)}`): Request {
  return new Request("https://example.test/api/swipe", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body,
  });
}

describe("POST /api/swipe", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DATABASE_WRITES_PAUSED", "0");
    mocks.resolveDemoSessionFromRequest.mockResolvedValue(session);
    mocks.checkSwipeLimit.mockResolvedValue(allowed);
  });

  it("pauses before session lookup, rate limiting, or database writes", async () => {
    vi.stubEnv("DATABASE_WRITES_PAUSED", "1");

    const response = await POST(
      request(JSON.stringify({ profileId: "p-08", action: "like" })),
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("retry-after")).toBe("60");
    expect(mocks.resolveDemoSessionFromRequest).not.toHaveBeenCalled();
    expect(mocks.checkSwipeLimit).not.toHaveBeenCalled();
    expect(mocks.submitSwipe).not.toHaveBeenCalled();
  });

  it("preserves the successful JSON response contract", async () => {
    const result = { action: "like", matched: true, profile: { id: "p-08" } };
    mocks.submitSwipe.mockResolvedValue(result);
    const body = { profileId: "p-08", action: "like", actorId: "untrusted-client-value" };

    const requestWithValidSession = request(JSON.stringify(body));
    const response = await POST(requestWithValidSession);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(result);
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
    expect(mocks.submitSwipe).toHaveBeenCalledWith("actor-1", "p-08", "like", {
      skipActorCheck: true,
    });
    expect(mocks.checkSwipeLimit).toHaveBeenCalledWith("actor-1");
    expect(mocks.resolveDemoSessionFromRequest).toHaveBeenCalledWith(requestWithValidSession);
  });

  it("rejects malformed and invalid requests before resolving identity", async () => {
    const malformed = await POST(request("{"));
    const invalid = await POST(request(JSON.stringify({ profileId: "", action: "like" })));

    expect(malformed.status).toBe(400);
    expect(invalid.status).toBe(400);
    expect(mocks.resolveDemoSessionFromRequest).not.toHaveBeenCalled();
  });

  it("rejects a missing session before accessing the database service", async () => {
    mocks.resolveDemoSessionFromRequest.mockResolvedValue(null);

    const response = await POST(
      request(JSON.stringify({ profileId: "p-08", action: "like" }), ""),
    );

    expect(response.status).toBe(401);
    expect(mocks.submitSwipe).not.toHaveBeenCalled();
    expect(mocks.checkSwipeLimit).not.toHaveBeenCalled();
  });

  it("rejects an invalid session before accessing the database service", async () => {
    mocks.resolveDemoSessionFromRequest.mockResolvedValue(null);

    const response = await POST(
      request(
        JSON.stringify({ profileId: "p-08", action: "like" }),
        `coy-discover-demo=${"b".repeat(43)}`,
      ),
    );

    expect(response.status).toBe(401);
    expect(mocks.submitSwipe).not.toHaveBeenCalled();
    expect(mocks.checkSwipeLimit).not.toHaveBeenCalled();
  });

  it("returns 429 when the validated session exceeds its limit", async () => {
    mocks.checkSwipeLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 17 });

    const response = await POST(request(JSON.stringify({ profileId: "p-08", action: "like" })));

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("17");
    expect(mocks.submitSwipe).not.toHaveBeenCalled();
  });

  it("returns 503 instead of bypassing an unavailable limiter", async () => {
    mocks.checkSwipeLimit.mockRejectedValue(new Error("limiter unavailable"));

    const response = await POST(request(JSON.stringify({ profileId: "p-08", action: "like" })));

    expect(response.status).toBe(503);
    expect(mocks.submitSwipe).not.toHaveBeenCalled();
  });

  it("preserves the conflict and missing-profile status codes", async () => {
    mocks.submitSwipe.mockRejectedValueOnce(
      new DiscoveryServiceError(
        "PROFILE_ALREADY_SWIPED",
        "This profile has already been swiped on.",
      ),
    );
    const conflict = await POST(request(JSON.stringify({ profileId: "p-08", action: "pass" })));

    mocks.submitSwipe.mockRejectedValueOnce(
      new DiscoveryServiceError("PROFILE_NOT_DISCOVERABLE", "Profile is not discoverable."),
    );
    const missing = await POST(request(JSON.stringify({ profileId: "unknown", action: "like" })));

    expect(conflict.status).toBe(409);
    expect(missing.status).toBe(404);
    await expect(conflict.json()).resolves.toEqual({
      error: "This profile has already been swiped on.",
    });
    await expect(missing.json()).resolves.toEqual({ error: "Profile not found." });
  });

  it("maps invalid, expired and self-swipe service errors to client errors", async () => {
    mocks.submitSwipe.mockRejectedValueOnce(
      new DiscoveryServiceError("SELF_SWIPE", "An actor cannot swipe on itself."),
    );
    const selfSwipe = await POST(request(JSON.stringify({ profileId: "own-profile", action: "like" })));

    mocks.submitSwipe.mockRejectedValueOnce(
      new DiscoveryServiceError("DEMO_SESSION_EXPIRED", "Session expired."),
    );
    const expiredSession = await POST(
      request(JSON.stringify({ profileId: "p-08", action: "like" })),
    );

    expect(selfSwipe.status).toBe(400);
    await expect(selfSwipe.json()).resolves.toEqual({
      error: "You cannot swipe on your own profile.",
    });
    expect(expiredSession.status).toBe(401);
    await expect(expiredSession.json()).resolves.toEqual({
      error: "A valid demo session is required.",
    });
  });

  it("returns the PostgreSQL service result for an idempotent repeated like", async () => {
    const result = { action: "like", matched: true, profile: { id: "p-08" } };
    mocks.submitSwipe.mockResolvedValue(result);

    const response = await POST(request(JSON.stringify({ profileId: "p-08", action: "like" })));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(result);
  });
});
