import { beforeEach, describe, expect, it, vi } from "vitest";

const sessionLookup = vi.hoisted(() => ({ findDemoSession: vi.fn() }));
vi.mock("./discovery-service", () => sessionLookup);

import {
  DEMO_SESSION_COOKIE_NAME,
  resolveDemoSessionFromRequest,
  serializeDemoSessionCookie,
} from "./request-identity";

describe("demo session cookies", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sets HttpOnly, SameSite, path, expiry, and production Secure attributes", () => {
    const expiresAt = new Date("2030-01-01T00:00:00.000Z");
    const cookie = serializeDemoSessionCookie("a".repeat(43), expiresAt, true);

    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain(`Expires=${expiresAt.toUTCString()}`);
  });

  it("resolves only one well-formed session cookie through session validation", async () => {
    const token = "a".repeat(43);
    const session = { id: "session-1", actorId: "actor-1", expiresAt: new Date() };
    sessionLookup.findDemoSession.mockResolvedValue(session);

    const request = new Request("https://example.test/api", {
      headers: { cookie: `other=value; ${DEMO_SESSION_COOKIE_NAME}=${token}` },
    });

    await expect(resolveDemoSessionFromRequest(request)).resolves.toEqual(session);
    expect(sessionLookup.findDemoSession).toHaveBeenCalledWith(token);
  });

  it("rejects duplicate or malformed session cookies without looking up a session", async () => {
    const duplicateCookie = new Request("https://example.test/api", {
      headers: {
        cookie: `${DEMO_SESSION_COOKIE_NAME}=${"a".repeat(43)}; ${DEMO_SESSION_COOKIE_NAME}=${"b".repeat(43)}`,
      },
    });
    const malformedCookie = new Request("https://example.test/api", {
      headers: { cookie: `${DEMO_SESSION_COOKIE_NAME}=not-a-token` },
    });

    await expect(resolveDemoSessionFromRequest(duplicateCookie)).resolves.toBeNull();
    await expect(resolveDemoSessionFromRequest(malformedCookie)).resolves.toBeNull();
    expect(sessionLookup.findDemoSession).not.toHaveBeenCalled();
  });
});
