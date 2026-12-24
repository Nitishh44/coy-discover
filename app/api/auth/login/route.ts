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
import { loginWithEmailPassword } from "@/lib/auth/service";
import {
  databaseWritesPausedResponse,
  isDatabaseWritesPaused,
} from "@/lib/db/write-pause";
import { checkAuthLoginLimit } from "@/lib/rate-limit";
import { getTrustedClientIp } from "@/lib/request-ip";

export async function POST(request: Request): Promise<Response> {
  if (isDatabaseWritesPaused()) {
    return databaseWritesPausedResponse();
  }

  const clientIp = getTrustedClientIp(request);
  if (!clientIp) {
    return jsonNoStore(
      { error: "Unable to sign in right now." },
      503,
    );
  }

  try {
    const body = await readJsonObject(request);
    const email = body && typeof body.email === "string" ? body.email : "";
    const password =
      body && typeof body.password === "string" ? body.password : "";

    const limit = await checkAuthLoginLimit(
      clientIp,
      email.length <= 320 ? email : "",
    );
    if (!limit.allowed) {
      return rateLimitResponse(limit.retryAfterSeconds);
    }

    if (!body) {
      return jsonNoStore(
        { error: "Invalid request body.", code: "INVALID_BODY" },
        400,
      );
    }

    const demoToken = getDemoSessionTokenFromCookie(request);
    const result = await loginWithEmailPassword({
      email,
      password,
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
      200,
      setCookies,
    );
  } catch (error) {
    return handleAuthError("POST /api/auth/login", error);
  }
}