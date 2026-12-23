import { afterEach, describe, expect, it, vi } from "vitest";
import { getTrustedClientIp } from "./request-ip";

describe("getTrustedClientIp", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses a stable local development identity outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VERCEL", "");

    expect(getTrustedClientIp(new Request("https://example.test"))).toBe("local-development");
  });

  it("accepts only a valid Vercel-provided client IP in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL", "1");

    expect(
      getTrustedClientIp(
        new Request("https://example.test", {
          headers: { "x-vercel-forwarded-for": "203.0.113.8" },
        }),
      ),
    ).toBe("203.0.113.8");
    expect(
      getTrustedClientIp(
        new Request("https://example.test", {
          headers: { "x-forwarded-for": "203.0.113.8" },
        }),
      ),
    ).toBeNull();
    expect(
      getTrustedClientIp(
        new Request("https://example.test", {
          headers: { "x-vercel-forwarded-for": "203.0.113.8, 198.51.100.2" },
        }),
      ),
    ).toBeNull();
  });

  it("fails closed outside a trusted production deployment", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL", "");

    expect(
      getTrustedClientIp(
        new Request("https://example.test", {
          headers: { "x-vercel-forwarded-for": "203.0.113.8" },
        }),
      ),
    ).toBeNull();
  });
});
