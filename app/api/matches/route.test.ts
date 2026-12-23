import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getMatches: vi.fn(),
  resolveDemoSessionFromRequest: vi.fn(),
}));
vi.mock("@/lib/db/discovery-service", () => ({ getMatches: mocks.getMatches }));
vi.mock("@/lib/db/request-identity", () => ({
  resolveDemoSessionFromRequest: mocks.resolveDemoSessionFromRequest,
}));

import { DiscoveryServiceError } from "@/lib/db/errors";
import { GET } from "./route";

describe("GET /api/matches", () => {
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
    mocks.getMatches.mockResolvedValue([]);

    const response = await GET(new Request("https://example.test/api/matches"));

    expect(response.status).toBe(200);
    expect(mocks.resolveDemoSessionFromRequest).toHaveBeenCalledOnce();
    expect(mocks.getMatches).toHaveBeenCalledWith("actor-1");
  });

  it("returns matched profile DTOs without caching", async () => {
    const matches = [
      {
        id: "p-08",
        name: "Jules",
        age: 25,
        photo: "/jules.jpg",
        bio: "Hello",
        location: "Greenpoint",
        interests: ["Reading"],
      },
    ];
    mocks.getMatches.mockResolvedValue(matches);

    const request = new Request("https://example.test/api/matches");
    const response = await GET(request);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(matches);
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
    expect(mocks.getMatches).toHaveBeenCalledWith("actor-1");
    expect(mocks.resolveDemoSessionFromRequest).toHaveBeenCalledWith(request);
  });

  it("returns the existing error contract when the database service fails", async () => {
  mocks.getMatches.mockRejectedValue(new Error("database failure"));

  const response = await GET(new Request("https://example.test/api/matches"));

  expect(response.status).toBe(500);
  await expect(response.json()).resolves.toEqual({ error: "Unable to load matches." });
  expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
});

  it("treats a session that expires during the database request as unauthorized", async () => {
    mocks.getMatches.mockRejectedValue(
      new DiscoveryServiceError("DEMO_SESSION_EXPIRED", "Session expired."),
    );

    const response = await GET(new Request("https://example.test/api/matches"));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "A valid demo session is required.",
    });
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
  });

  it("rejects a missing or invalid session before accessing the database service", async () => {
    mocks.resolveDemoSessionFromRequest.mockResolvedValue(null);

    const response = await GET(new Request("https://example.test/api/matches"));

    expect(response.status).toBe(401);
    expect(mocks.getMatches).not.toHaveBeenCalled();
  });
});
