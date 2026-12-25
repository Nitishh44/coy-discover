import {
  getAuthSessionToken,
  serializeClearAuthSessionCookie,
  shouldUseSecureCookie,
} from "@/lib/auth/cookies";
import { handleAuthError, jsonNoStore } from "@/lib/auth/request";
import { findAuthSession } from "@/lib/auth/service";

export async function GET(request: Request): Promise<Response> {
  try {
    const token = getAuthSessionToken(request);
    if (!token) {
      return jsonNoStore({ authenticated: false, user: null }, 200);
    }

    const session = await findAuthSession(token);
    if (!session) {
      const secure = shouldUseSecureCookie(request);
      return jsonNoStore(
        { authenticated: false, user: null },
        200,
        [serializeClearAuthSessionCookie(secure)],
      );
    }

    return jsonNoStore({ authenticated: true, user: session.user }, 200);
  } catch (error) {
    return handleAuthError("GET /api/auth/me", error);
  }
}