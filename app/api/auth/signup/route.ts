import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import {
  getDemoSessionTokenFromCookie,
  serializeAuthSessionCookie,
  serializeClearDemoSessionCookie,
  shouldUseSecureCookie,
} from "@/lib/auth/cookies";
import {
  handleAuthError,
  jsonNoStore,
  rateLimitResponse,
  readJsonObject,
} from "@/lib/auth/request";
import { signupWithEmailPassword } from "@/lib/auth/service";
import {
  databaseWritesPausedResponse,
  isDatabaseWritesPaused,
} from "@/lib/db/write-pause";
import { checkAuthSignupLimit } from "@/lib/rate-limit";
import { getTrustedClientIp } from "@/lib/request-ip";

export async function POST(request: Request): Promise<Response> {
  if (isDatabaseWritesPaused()) {
    return databaseWritesPausedResponse();
  }

  const clientIp = getTrustedClientIp(request);
  if (!clientIp) {
    return jsonNoStore(
      { error: "Unable to create an account right now." },
      503,
    );
  }

  try {
    const limit = await checkAuthSignupLimit(clientIp);
    if (!limit.allowed) {
      return rateLimitResponse(limit.retryAfterSeconds);
    }

    const body = await readJsonObject(request);
    if (!body) {
      return jsonNoStore(
        { error: "Invalid request body.", code: "INVALID_BODY" },
        400,
      );
    }

    const email = typeof body.email === "string" ? body.email : "";
    const password = typeof body.password === "string" ? body.password : "";

    const otp = typeof body.otp === "string" ? body.otp.trim() : "";
    if (!/^\d{6}$/.test(otp)) {
      return jsonNoStore(
        {
          error:
            "Please enter the 6-digit verification code sent to your email.",
        },
        400,
      );
    }

    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) {
      return jsonNoStore({ error: "OTP verification unavailable." }, 503);
    }

    const redis = new Redis({ url, token });
    const normalizedEmail = email.trim().toLowerCase();
    const otpKey = `roleswipe:signup-otp:${createHash("sha256").update(normalizedEmail, "utf8").digest("hex")}`;
    const storedHash = await redis.get<string>(otpKey);
    const providedHash = createHash("sha256")
      .update(`${normalizedEmail}:${otp}`, "utf8")
      .digest("hex");

    if (!storedHash || storedHash !== providedHash) {
      return jsonNoStore(
        { error: "Invalid or expired verification code." },
        400,
      );
    }

    await redis.del(otpKey);

    const fullName =
      typeof body.fullName === "string" ? body.fullName : undefined;
    const role = body.role === "COMPANY" ? "COMPANY" : "CANDIDATE";
    const companyName =
      typeof body.companyName === "string" ? body.companyName : undefined;
    const demoToken =
      role === "CANDIDATE" ? getDemoSessionTokenFromCookie(request) : null;

    const result = await signupWithEmailPassword({
      email,
      password,
      fullName,
      role,
      companyName,
      demoToken,
    });

    const secure = shouldUseSecureCookie(request);
    const setCookies = [
      serializeAuthSessionCookie(result.token, result.expiresAt, secure),
    ];
    if (demoToken) {
      setCookies.push(serializeClearDemoSessionCookie(secure));
    }

    return jsonNoStore(
      {
        user: result.user,
        mergedGuestData: result.mergedGuestData,
      },
      201,
      setCookies,
    );
  } catch (error) {
    return handleAuthError("POST /api/auth/signup", error);
  }
}