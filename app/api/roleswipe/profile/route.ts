import {
  asOptionalString,
  asOptionalStringArray,
  handleRoleSwipeError,
  jsonNoStore,
  readJsonObject,
  resolveCandidateFromRequest,
} from "@/lib/roleswipe/request-context";
import { updateCandidateProfile } from "@/lib/roleswipe/service";

export async function GET(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  return jsonNoStore({ candidate: resolved.value.candidate });
}

export async function PATCH(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  const body = await readJsonObject(request);
  if (!body) {
    return jsonNoStore({ error: "Invalid JSON body." }, 400);
  }

  let graduationYear: number | null | undefined;
  if (body.graduationYear === null) {
    graduationYear = null;
  } else if (typeof body.graduationYear === "number") {
    graduationYear = body.graduationYear;
  } else if (body.graduationYear !== undefined) {
    return jsonNoStore(
      { error: "graduationYear must be a number or null." },
      400,
    );
  }

  let openToRemote: boolean | undefined;
  if (typeof body.openToRemote === "boolean") {
    openToRemote = body.openToRemote;
  } else if (body.openToRemote !== undefined) {
    return jsonNoStore({ error: "openToRemote must be a boolean." }, 400);
  }

  try {
    const candidate = await updateCandidateProfile(resolved.value.candidate.id, {
      fullName: asOptionalString(body.fullName),
      degree: asOptionalString(body.degree),
      graduationYear,
      targetRoles: asOptionalStringArray(body.targetRoles),
      skills: asOptionalStringArray(body.skills),
      preferredCities: asOptionalStringArray(body.preferredCities),
      openToRemote,
      resumeText: asOptionalString(body.resumeText),
    });

    return jsonNoStore({ candidate });
  } catch (error) {
    return handleRoleSwipeError("PATCH /api/roleswipe/profile", error);
  }
}