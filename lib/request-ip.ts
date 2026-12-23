import { isIP } from "node:net";

export function getTrustedClientIp(request: Request): string | null {
  if (process.env.NODE_ENV !== "production") {
    return "local-development";
  }

  if (process.env.VERCEL !== "1") {
    return null;
  }

  const forwardedIp = request.headers.get("x-vercel-forwarded-for")?.trim();
  return forwardedIp && isIP(forwardedIp) !== 0 ? forwardedIp : null;
}
