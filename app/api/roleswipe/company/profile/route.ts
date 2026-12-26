import { resolveAuthSessionFromRequest } from "@/lib/auth/request";
import { prisma } from "@/lib/prisma";
import { assertDatabaseWritesEnabled } from "@/lib/db/write-pause";
import {
  asOptionalString,
  handleRoleSwipeError,
  jsonNoStore,
  readJsonObject,
} from "@/lib/roleswipe/request-context";

function sanitizeWebsite(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(
      trimmed.startsWith("http://") || trimmed.startsWith("https://")
        ? trimmed
        : `https://${trimmed}`,
    );
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

export async function GET(request: Request): Promise<Response> {
  const authSession = await resolveAuthSessionFromRequest(request);
  if (!authSession) {
    return jsonNoStore({ error: "Please sign in first." }, 401);
  }
  if (authSession.user.role !== "COMPANY") {
    return jsonNoStore(
      { error: "Only Company / Recruiter accounts can access this profile." },
      403,
    );
  }

  try {
    const profile = await prisma.companyProfile.findUnique({
      where: { userId: authSession.user.id },
      select: {
        id: true,
        companyName: true,
        website: true,
        tagline: true,
        updatedAt: true,
      },
    });

    return jsonNoStore({
      profile: profile ?? {
        id: null,
        companyName: "",
        website: "",
        tagline: "",
        updatedAt: null,
      },
    });
  } catch (error) {
    return handleRoleSwipeError("GET /api/roleswipe/company/profile", error);
  }
}

export async function PATCH(request: Request): Promise<Response> {
  const authSession = await resolveAuthSessionFromRequest(request);
  if (!authSession) {
    return jsonNoStore({ error: "Please sign in first." }, 401);
  }
  if (authSession.user.role !== "COMPANY") {
    return jsonNoStore(
      { error: "Only Company / Recruiter accounts can update this profile." },
      403,
    );
  }

  const body = await readJsonObject(request);
  if (!body) {
    return jsonNoStore({ error: "Invalid JSON body." }, 400);
  }

  const companyName = (asOptionalString(body.companyName) ?? "").trim().slice(0, 100);
  const rawWebsite = asOptionalString(body.website) ?? "";
  const website = sanitizeWebsite(rawWebsite);
  const tagline = (asOptionalString(body.tagline) ?? "").trim().slice(0, 240);

  if (!companyName) {
    return jsonNoStore({ error: "Company name is required." }, 400);
  }

  try {
    assertDatabaseWritesEnabled();

    const updated = await prisma.companyProfile.upsert({
      where: { userId: authSession.user.id },
      create: {
        userId: authSession.user.id,
        companyName,
        website,
        tagline,
      },
      update: {
        companyName,
        website,
        tagline,
      },
      select: {
        id: true,
        companyName: true,
        website: true,
        tagline: true,
        updatedAt: true,
      },
    });

    return jsonNoStore({ profile: updated });
  } catch (error) {
    return handleRoleSwipeError("PATCH /api/roleswipe/company/profile", error);
  }
}