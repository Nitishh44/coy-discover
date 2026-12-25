import {
  getAuthSessionToken,
  serializeClearAuthSessionCookie,
  shouldUseSecureCookie,
} from "@/lib/auth/cookies";
import { handleAuthError, jsonNoStore } from "@/lib/auth/request";
import { revokeAuthSession } from "@/lib/auth/service";
import {
  databaseWritesPausedResponse,
  isDatabaseWritesPaused,
} from "@/lib/db/write-pause";

export async function POST(request: Request): Promise<Response> {
  const token = getAuthSessionToken(request);

  if (token && isDatabaseWritesPaused()) {
    return databaseWritesPausedResponse();
  }

  try {
    if (token) {
      await revokeAuthSession(token);
    }

    const secure = shouldUseSecureCookie(request);
    return jsonNoStore(
      { ok: true },
      200,
      [serializeClearAuthSessionCookie(secure)],
    );
  } catch (error) {
    return handleAuthError("POST /api/auth/logout", error);
  }
}