import { createHash } from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export type RateLimitDecision = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export class RateLimitUnavailableError extends Error {
  constructor() {
    super("The distributed rate limiter is unavailable.");
    this.name = "RateLimitUnavailableError";
  }
}

type UpstashLimiter = {
  limit(identifier: string): Promise<{ success: boolean; reset: number }>;
};

const limiters = new Map<string, UpstashLimiter>();

function getLimiter(
  key: string,
  limit: number,
  window: `${number} ${"m" | "h"}`,
): UpstashLimiter {
  const cached = limiters.get(key);
  if (cached) {
    return cached;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new RateLimitUnavailableError();
  }

  try {
    const limiter = new Ratelimit({
      redis: new Redis({ url, token }),
      limiter: Ratelimit.slidingWindow(limit, window),
      prefix: `coy-discover:${key}`,
      analytics: false,
    });
    limiters.set(key, limiter);
    return limiter;
  } catch {
    throw new RateLimitUnavailableError();
  }
}

function hashIdentifier(kind: string, value: string): string {
  return `${kind}:${createHash("sha256").update(value, "utf8").digest("hex")}`;
}

async function consume(
  limiter: UpstashLimiter,
  identifier: string,
): Promise<RateLimitDecision> {
  try {
    const result = await limiter.limit(identifier);
    return {
      allowed: result.success,
      retryAfterSeconds: Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)),
    };
  } catch {
    throw new RateLimitUnavailableError();
  }
}

export async function checkDemoSessionCreationLimit(
  clientIp: string,
): Promise<RateLimitDecision> {
  const identifier = hashIdentifier("ip", clientIp);
  const hourly = await consume(getLimiter("demo-session-hour", 20, "1 h"), identifier);
  if (!hourly.allowed) {
    return hourly;
  }

  return consume(getLimiter("demo-session-ten-minutes", 5, "10 m"), identifier);
}

export async function checkSwipeLimit(actorId: string): Promise<RateLimitDecision> {
  const identifier = hashIdentifier("actor", actorId);
  return consume(getLimiter("swipe-minute", 30, "1 m"), identifier);
}

export async function checkAuthSignupLimit(
  clientIp: string,
): Promise<RateLimitDecision> {
  const identifier = hashIdentifier("ip", clientIp);
  const hourly = await consume(
    getLimiter("auth-signup-hour", 50, "1 h"),
    identifier,
  );
  if (!hourly.allowed) {
    return hourly;
  }

  return consume(getLimiter("auth-signup-ten-minutes", 5, "10 m"), identifier);
}

export async function checkAuthLoginLimit(
  clientIp: string,
  email: string,
): Promise<RateLimitDecision> {
  const ipId = hashIdentifier("ip", clientIp);
  const ipDecision = await consume(
    getLimiter("auth-login-ip-ten-minutes", 20, "10 m"),
    ipId,
  );
  if (!ipDecision.allowed) {
    return ipDecision;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) {
    return ipDecision;
  }

  const emailId = hashIdentifier("email", normalizedEmail);
  return consume(getLimiter("auth-login-email-15m", 10, "15 m"), emailId);
}

export async function checkPasswordResetRequestLimit(
  clientIp: string,
  email: string,
): Promise<RateLimitDecision> {
  const ipId = hashIdentifier("ip", clientIp);
  const ipDecision = await consume(
    getLimiter("auth-reset-req-ip-hour", 10, "1 h"),
    ipId,
  );
  if (!ipDecision.allowed) {
    return ipDecision;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) {
    return ipDecision;
  }

  const emailId = hashIdentifier("email", normalizedEmail);
  return consume(getLimiter("auth-reset-req-email-hour", 3, "1 h"), emailId);
}

export async function checkPasswordResetConfirmLimit(
  clientIp: string,
): Promise<RateLimitDecision> {
  const identifier = hashIdentifier("ip", clientIp);
  return consume(getLimiter("auth-reset-confirm-15m", 10, "15 m"), identifier);
}
export async function checkCompanyJobsLimit(
  userId: string,
): Promise<RateLimitDecision> {
  const identifier = hashIdentifier("company", userId);
  return consume(getLimiter("company-jobs-minute", 30, "1 m"), identifier);
}