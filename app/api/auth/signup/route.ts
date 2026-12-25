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