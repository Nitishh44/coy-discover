import { AUTH_TOKEN_PATTERN } from "./crypto";

export const AUTH_SESSION_COOKIE_NAME = "coy-discover-session";
export const DEMO_COOKIE_NAME = "coy-discover-demo"; // Keep in sync with lib/db/request-identity.ts

function serializeClearCookie(cookieName: string, secure: boolean): string {
  const secureAttribute = secure ? "; Secure" : "";
  return `${cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secureAttribute}`;
}

function getSingleTokenCookie(
  request: Request,
  cookieName: string,
): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) {
    return null;
  }

  const prefix = `${cookieName}=`;
  const matches = cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(prefix));

  if (matches.length !== 1) {
    return null;
  }

  const token = matches[0].slice(prefix.length);
  return AUTH_TOKEN_PATTERN.test(token) ? token : null;
}

export function shouldUseSecureCookie(request: Request): boolean {
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) {
    return forwardedProto === "https";
  }

  try {
    const url = new URL(request.url);
    if (url.protocol === "https:") {
      return true;
    }
    if (
      process.env.NODE_ENV === "production" &&
      url.hostname !== "localhost" &&
      url.hostname !== "127.0.0.1"
    ) {
      return true;
    }
  } catch {
    return process.env.NODE_ENV === "production";
  }

  return false;
}

export function serializeAuthSessionCookie(
  token: string,
  expiresAt: Date,
  secure: boolean,
): string {
  if (!AUTH_TOKEN_PATTERN.test(token) || !Number.isFinite(expiresAt.getTime())) {
    throw new Error("Cannot serialize an invalid auth session cookie.");
  }

  const secureAttribute = secure ? "; Secure" : "";
  return `${AUTH_SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${secureAttribute}`;
}

export function serializeClearAuthSessionCookie(secure: boolean): string {
  return serializeClearCookie(AUTH_SESSION_COOKIE_NAME, secure);
}

export function serializeClearDemoSessionCookie(secure: boolean): string {
  return serializeClearCookie(DEMO_COOKIE_NAME, secure);
}

export function getAuthSessionToken(request: Request): string | null {
  return getSingleTokenCookie(request, AUTH_SESSION_COOKIE_NAME);
}

export function getDemoSessionTokenFromCookie(request: Request): string | null {
  return getSingleTokenCookie(request, DEMO_COOKIE_NAME);
}