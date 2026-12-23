import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDiscoveryFeed: vi.fn(),
  resolveDemoSessionFromRequest: vi.fn(),
}));
vi.mock("@/lib/db/discovery-service", () => ({
  getDiscoveryFeed: mocks.getDiscoveryFeed,
}));
vi.mock("@/lib/db/request-identity", () => ({
  resolveDemoSessionFromRequest: mocks.resolveDemoSessionFromRequest,
}));

import { DiscoveryServiceError } from "@/lib/db/errors";
import { GET } from "./route";

describe("GET /api/feed", () => {
  const session = { id: "session-1", actorId: "actor-1", expiresAt: new Date() };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveDemoSessionFromRequest.mockResolvedValue(session);
  });

  it("remains available while database writes are paused", async () => {
    vi.stubEnv("DATABASE_WRITES_PAUSED", "1");
    mocks.getDiscoveryFeed.mockResolvedValue([]);

    const response = await GET(new Request("https://example.test/api/feed"));

    expect(response.status).toBe(200);
    expect(mocks.resolveDemoSessionFromRequest).toHaveBeenCalledOnce();
    expect(mocks.getDiscoveryFeed).toHaveBeenCalledWith("actor-1");
  });

  it("returns profile DTOs without caching", async () => {
    const profiles = [
      {
        id: "p-01",
        name: "Maya",
        age: 24,
        photo: "/maya.jpg",
        bio: "Hello",
        location: "Brooklyn",
        interests: ["Coffee"],
      },
    ];
    mocks.getDiscoveryFeed.mockResolvedValue(profiles);

    const request = new Request("https://example.test/api/feed");
    const response = await GET(request);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(profiles);
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
    expect(mocks.getDiscoveryFeed).toHaveBeenCalledWith("actor-1");
    expect(mocks.resolveDemoSessionFromRequest).toHaveBeenCalledWith(request);
  });

  it("returns the existing error contract when the database service fails", async () => {
    mocks.getDiscoveryFeed.mockRejectedValue(new Error("database failure"));

    const response = await GET(new Request("https://example.test/api/feed"));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Unable to load the discovery feed.",
    });
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
  });

  it("treats a session that expires during the database request as unauthorized", async () => {
    mocks.getDiscoveryFeed.mockRejectedValue(
      new DiscoveryServiceError("DEMO_SESSION_EXPIRED", "Session expired."),
    );

    const response = await GET(new Request("https://example.test/api/feed"));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "A valid demo session is required.",
    });
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
  });

  it("rejects a missing or invalid session before accessing the database service", async () => {
    mocks.resolveDemoSessionFromRequest.mockResolvedValue(null);

    const response = await GET(new Request("https://example.test/api/feed"));

    expect(response.status).toBe(401);
    expect(mocks.getDiscoveryFeed).not.toHaveBeenCalled();
  });
});
