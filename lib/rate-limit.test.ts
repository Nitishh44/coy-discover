import { afterEach, describe, expect, it, vi } from "vitest";

const upstash = vi.hoisted(() => ({
  configs: [] as Array<{
    limiter: { limit: number; window: string };
    prefix: string;
  }>,
  redisConfigs: [] as Array<{ url: string; token: string }>,
  identifiers: [] as string[],
  results: [] as Array<{ success: boolean; reset: number } | Error>,
}));

vi.mock("@upstash/redis", () => ({
  Redis: class {
    constructor(config: { url: string; token: string }) {
      upstash.redisConfigs.push(config);
    }
  },
}));

vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow(limit: number, window: string) {
      return { limit, window };
    }

    constructor(config: {
      limiter: { limit: number; window: string };
      prefix: string;
    }) {
      upstash.configs.push(config);
    }

    async limit(identifier: string) {
      upstash.identifiers.push(identifier);
      const result = upstash.results.shift() ?? {
        success: true,
        reset: Date.now() + 60_000,
      };
      if (result instanceof Error) {
        throw result;
      }
      return result;
    }
  },
}));

async function loadRateLimitModule() {
  vi.resetModules();
  return import("./rate-limit");
}

describe("distributed rate limits", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    upstash.configs.length = 0;
    upstash.redisConfigs.length = 0;
    upstash.identifiers.length = 0;
    upstash.results.length = 0;
    vi.resetModules();
  });

  it("applies both approved IP limits without placing the IP in Redis identifiers", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    const { checkDemoSessionCreationLimit } = await loadRateLimitModule();

    const result = await checkDemoSessionCreationLimit("203.0.113.11");

    expect(result.allowed).toBe(true);
    expect(upstash.configs.map(({ limiter }) => limiter)).toEqual([
      { limit: 20, window: "1 h" },
      { limit: 5, window: "10 m" },
    ]);
    expect(upstash.identifiers).toHaveLength(2);
    expect(upstash.identifiers.every((identifier) => !identifier.includes("203.0.113.11"))).toBe(
      true,
    );
    expect(upstash.redisConfigs).toHaveLength(2);
  });

  it("does not consume the short window after the hourly limit is reached", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    upstash.results.push({ success: false, reset: Date.now() + 30_000 });
    const { checkDemoSessionCreationLimit } = await loadRateLimitModule();

    const result = await checkDemoSessionCreationLimit("203.0.113.12");

    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
    expect(upstash.configs).toHaveLength(1);
    expect(upstash.configs[0].limiter).toEqual({ limit: 20, window: "1 h" });
  });

  it("applies the 30-per-minute session limit using a hashed actor identifier", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    const { checkSwipeLimit } = await loadRateLimitModule();

    const result = await checkSwipeLimit("private-actor-id");

    expect(result.allowed).toBe(true);
    expect(upstash.configs[0].limiter).toEqual({ limit: 30, window: "1 m" });
    expect(upstash.identifiers[0]).not.toContain("private-actor-id");
  });

  it("fails closed when credentials are absent or Upstash errors", async () => {
    const { checkSwipeLimit: withoutCredentials, RateLimitUnavailableError } =
      await loadRateLimitModule();
    await expect(withoutCredentials("actor-a")).rejects.toBeInstanceOf(
      RateLimitUnavailableError,
    );

    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    upstash.results.push(new Error("upstream failure"));
    const {
      checkSwipeLimit,
      RateLimitUnavailableError: FreshRateLimitUnavailableError,
    } = await loadRateLimitModule();

    await expect(checkSwipeLimit("actor-b")).rejects.toBeInstanceOf(
      FreshRateLimitUnavailableError,
    );
  });
});
