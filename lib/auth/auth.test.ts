import { describe, expect, it } from "vitest";
import {
  AUTH_SESSION_COOKIE_NAME,
  DEMO_COOKIE_NAME,
  getAuthSessionToken,
  getDemoSessionTokenFromCookie,
  serializeAuthSessionCookie,
  serializeClearAuthSessionCookie,
  serializeClearDemoSessionCookie,
  shouldUseSecureCookie,
} from "./cookies";
import {
  AUTH_TOKEN_PATTERN,
  generateOpaqueToken,
  hashAuthToken,
  hashPassword,
  isValidEmailFormat,
  normalizeEmail,
  verifyPassword,
} from "./crypto";

describe("lib/auth/crypto", () => {
  it("normalizes and validates email addresses", () => {
    expect(normalizeEmail("  Nitish@Example.COM ")).toBe("nitish@example.com");
    expect(isValidEmailFormat("nitish@example.com")).toBe(true);
    expect(isValidEmailFormat("not-an-email")).toBe(false);
    expect(isValidEmailFormat("missing@domain")).toBe(false);
    expect(isValidEmailFormat("a b@example.com")).toBe(false);
  });

  it("generates 43-char URL-safe opaque tokens and SHA-256 hashes them", () => {
    const tokenA = generateOpaqueToken();
    const tokenB = generateOpaqueToken();

    expect(tokenA).toMatch(AUTH_TOKEN_PATTERN);
    expect(tokenB).toMatch(AUTH_TOKEN_PATTERN);
    expect(tokenA).not.toBe(tokenB);

    const hashA = hashAuthToken(tokenA);
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
    expect(hashA).toBe(hashAuthToken(tokenA));
    expect(hashA).not.toBe(hashAuthToken(tokenB));
    expect(() => hashAuthToken("short-token")).toThrow();
  });

  it("hashes and verifies passwords with random scrypt salts", async () => {
    const hash1 = await hashPassword("StrongPass123!");
    const hash2 = await hashPassword("StrongPass123!");

    expect(hash1).not.toBe(hash2);
    expect(hash1.startsWith("scrypt$16384$8$1$")).toBe(true);
    expect(await verifyPassword("StrongPass123!", hash1)).toBe(true);
    expect(await verifyPassword("WrongPass123!", hash1)).toBe(false);
    expect(await verifyPassword("", hash1)).toBe(false);
    expect(await verifyPassword("StrongPass123!", "invalid-hash")).toBe(false);
    await expect(hashPassword("short")).rejects.toThrow();
  });
});

describe("lib/auth/cookies", () => {
  it("serializes and parses auth and demo cookies safely", () => {
    const token = generateOpaqueToken();
    const expiresAt = new Date("2027-01-24T00:00:00.000Z");

    const cookieHeader = serializeAuthSessionCookie(token, expiresAt, true);
    expect(cookieHeader).toContain(`${AUTH_SESSION_COOKIE_NAME}=${token}`);
    expect(cookieHeader).toContain("HttpOnly");
    expect(cookieHeader).toContain("SameSite=Lax");
    expect(cookieHeader).toContain("Secure");

    const request = new Request("https://example.com/api/auth/me", {
      headers: {
        cookie: `${AUTH_SESSION_COOKIE_NAME}=${token}; ${DEMO_COOKIE_NAME}=${token}`,
      },
    });
    expect(getAuthSessionToken(request)).toBe(token);
    expect(getDemoSessionTokenFromCookie(request)).toBe(token);

    const duplicateCookieRequest = new Request(
      "https://example.com/api/auth/me",
      {
        headers: {
          cookie: `${AUTH_SESSION_COOKIE_NAME}=${token}; ${AUTH_SESSION_COOKIE_NAME}=${token}`,
        },
      },
    );
    expect(getAuthSessionToken(duplicateCookieRequest)).toBeNull();
  });

  it("serializes clear cookies and detects secure cookie flag", () => {
    expect(serializeClearAuthSessionCookie(true)).toContain(
      `${AUTH_SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    );
    expect(serializeClearDemoSessionCookie(false)).toContain(
      `${DEMO_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    );

    expect(
      shouldUseSecureCookie(
        new Request("https://coy-discover.vercel.app/api/auth/me"),
      ),
    ).toBe(true);
    expect(
      shouldUseSecureCookie(new Request("http://localhost:3000/api/auth/me")),
    ).toBe(false);
    expect(
      shouldUseSecureCookie(
        new Request("http://localhost:3000/api/auth/me", {
          headers: { "x-forwarded-proto": "https" },
        }),
      ),
    ).toBe(true);
    expect(
      shouldUseSecureCookie(
        new Request("https://example.com/api/auth/me", {
          headers: { "x-forwarded-proto": "http" },
        }),
      ),
    ).toBe(false);
  });
});