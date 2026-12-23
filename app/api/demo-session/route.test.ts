import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createDemoSessionMock = vi.hoisted(() => vi.fn());
const requestIdentityMocks = vi.hoisted(() => ({
  resolveDemoSessionFromRequest: vi.fn(),
  serializeDemoSessionCookie: vi.fn(),
}));
const rateLimitMocks = vi.hoisted(() => ({ checkDemoSessionCreationLimit: vi.fn() }));
const requestIpMock = vi.hoisted(() => ({ getTrustedClientIp: vi.fn() }));
vi.mock("@/lib/db/discovery-service", () => ({
  createDemoSession: createDemoSessionMock,
}));
vi.mock("@/lib/db/request-identity", () => requestIdentityMocks);
vi.mock("@/lib/rate-limit", () => rateLimitMocks);
vi.mock("@/lib/request-ip", () => requestIpMock);

import { POST } from "./route";

describe("POST /api/demo-session", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  beforeEach(() => {
    vi.stubEnv("DATABASE_WRITES_PAUSED", "0");
    requestIpMock.getTrustedClientIp.mockReturnValue("local-development");
    rateLimitMocks.checkDemoSessionCreationLimit.mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 0,
    });
  });

  it("pauses before session lookup, rate limiting, or database writes", async () => {
    vi.stubEnv("DATABASE_WRITES_PAUSED", "1");

    const response = await POST(new Request("https://example.test/api/demo-session"));

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("retry-after")).toBe("60");
    expect(requestIdentityMocks.resolveDemoSessionFromRequest).not.toHaveBeenCalled();
    expect(requestIpMock.getTrustedClientIp).not.toHaveBeenCalled();
    expect(rateLimitMocks.checkDemoSessionCreationLimit).not.toHaveBeenCalled();
    expect(createDemoSessionMock).not.toHaveBeenCalled();
  });

  it("reuses a valid cookie session without creating another session", async () => {
    requestIdentityMocks.resolveDemoSessionFromRequest.mockResolvedValue({
      id: "session-1",
      actorId: "actor-1",
      expiresAt: new Date("2030-01-01T00:00:00.000Z"),
    });

    const response = await POST(new Request("https://example.test/api/demo-session"));

    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(createDemoSessionMock).not.toHaveBeenCalled();
    expect(rateLimitMocks.checkDemoSessionCreationLimit).not.toHaveBeenCalled();
  });

  it("delivers the raw token only as an HttpOnly cookie", async () => {
    const token = "a".repeat(43);
    const expiresAt = new Date("2030-01-01T00:00:00.000Z");
    requestIdentityMocks.resolveDemoSessionFromRequest.mockResolvedValue(null);
    requestIdentityMocks.serializeDemoSessionCookie.mockReturnValue(
      `coy-discover-demo=${token}; HttpOnly; SameSite=Lax; Path=/; Secure; Expires=${expiresAt.toUTCString()}`,
    );
    createDemoSessionMock.mockResolvedValue({
      id: "session-1",
      actorId: "actor-1",
      expiresAt,
      token,
    });
    vi.stubEnv("NODE_ENV", "production");

    const response = await POST(new Request("https://example.test/api/demo-session"));
    const cookie = response.headers.get("set-cookie");

    expect(response.status).toBe(204);
    expect(cookie).toContain(`coy-discover-demo=${token}`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain(`Expires=${expiresAt.toUTCString()}`);
    await expect(response.text()).resolves.toBe("");
    expect(rateLimitMocks.checkDemoSessionCreationLimit).toHaveBeenCalledWith(
      "local-development",
    );
  });

  it("returns 429 and does not create a session when the IP limit is reached", async () => {
    requestIdentityMocks.resolveDemoSessionFromRequest.mockResolvedValue(null);
    rateLimitMocks.checkDemoSessionCreationLimit.mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 60,
    });

    const response = await POST(new Request("https://example.test/api/demo-session"));

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(createDemoSessionMock).not.toHaveBeenCalled();
  });

  it("fails closed when the limiter is unavailable", async () => {
    requestIdentityMocks.resolveDemoSessionFromRequest.mockResolvedValue(null);
    rateLimitMocks.checkDemoSessionCreationLimit.mockRejectedValue(new Error("unavailable"));

    const response = await POST(new Request("https://example.test/api/demo-session"));

    expect(response.status).toBe(503);
    expect(createDemoSessionMock).not.toHaveBeenCalled();
  });

  it("fails closed if no trusted client IP is available", async () => {
    requestIdentityMocks.resolveDemoSessionFromRequest.mockResolvedValue(null);
    requestIpMock.getTrustedClientIp.mockReturnValue(null);

    const response = await POST(new Request("https://example.test/api/demo-session"));

    expect(response.status).toBe(503);
    expect(rateLimitMocks.checkDemoSessionCreationLimit).not.toHaveBeenCalled();
    expect(createDemoSessionMock).not.toHaveBeenCalled();
  });
});
