import { findDemoSession, type DemoSessionLookup } from "./discovery-service";

export const DEMO_SESSION_COOKIE_NAME = "coy-discover-demo";
const DEMO_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function serializeDemoSessionCookie(
  token: string,
  expiresAt: Date,
  secure: boolean,
): string {
  if (!DEMO_TOKEN_PATTERN.test(token) || !Number.isFinite(expiresAt.getTime())) {
    throw new Error("Cannot serialize an invalid demo session cookie.");
  }

  const secureAttribute = secure ? "; Secure" : "";
  return `${DEMO_SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${secureAttribute}`;
}

function getDemoSessionToken(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) {
    return null;
  }

  const cookieValues = cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(`${DEMO_SESSION_COOKIE_NAME}=`));

  if (cookieValues.length !== 1) {
    return null;
  }

  const token = cookieValues[0].slice(DEMO_SESSION_COOKIE_NAME.length + 1);
  return DEMO_TOKEN_PATTERN.test(token) ? token : null;
}

export async function resolveDemoSessionFromRequest(
  request: Request,
): Promise<DemoSessionLookup | null> {
  const token = getDemoSessionToken(request);
  return token ? findDemoSession(token) : null;
}
