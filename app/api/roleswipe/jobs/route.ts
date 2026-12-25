import { resolveAuthSessionFromRequest } from "@/lib/auth/request";
import type { WorkMode } from "@/generated/prisma/client";
import {
  asOptionalString,
  asOptionalStringArray,
  handleRoleSwipeError,
  jsonNoStore,
  readJsonObject,
  resolveCandidateFromRequest,
} from "@/lib/roleswipe/request-context";
import { createPastedJob, getJobFeed } from "@/lib/roleswipe/service";

const VALID_WORK_MODES = new Set<string>(["REMOTE", "HYBRID", "ONSITE"]);

function parseWorkMode(raw: string | null | undefined): WorkMode | undefined {
  if (!raw) {
    return undefined;
  }
  const upper = raw.trim().toUpperCase();
  return VALID_WORK_MODES.has(upper) ? (upper as WorkMode) : undefined;
}

export async function GET(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit")?.trim();
  let limit: number | undefined;
  if (rawLimit) {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed)) {
      return jsonNoStore({ error: "limit must be an integer." }, 400);
    }
    limit = parsed;
  }

  const rawWorkMode = url.searchParams.get("workMode")?.trim();
  const workMode = parseWorkMode(rawWorkMode);
  if (rawWorkMode && !workMode) {
    return jsonNoStore(
      { error: "workMode must be REMOTE, HYBRID, or ONSITE." },
      400,
    );
  }

  const fresherOnly = url.searchParams.get("fresherOnly") === "true";
  const search = url.searchParams.get("search") ?? undefined;

  try {
    const jobs = await getJobFeed(resolved.value.candidate.id, {
      limit,
      workMode,
      fresherOnly,
      search,
    });
    return jsonNoStore({ jobs });
  } catch (error) {
    return handleRoleSwipeError("GET /api/roleswipe/jobs", error);
  }
}

export async function POST(request: Request): Promise<Response> {
  const authSession = await resolveAuthSessionFromRequest(request);
  if (!authSession) {
    return jsonNoStore(
      { error: "Please sign in with a Company account to post jobs." },
      401,
    );
  }
  if (authSession.user.role !== "COMPANY") {
    return jsonNoStore(
      { error: "Only Company / Recruiter accounts can post public jobs." },
      403,
    );
  }
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  const body = await readJsonObject(request);
  if (!body) {
    return jsonNoStore({ error: "Invalid JSON body." }, 400);
  }

  const title = asOptionalString(body.title) ?? "";
  const company = asOptionalString(body.company) ?? "";
  const description = asOptionalString(body.description) ?? "";
  const rawWorkMode = asOptionalString(body.workMode);
  const workMode = parseWorkMode(rawWorkMode);
  if (rawWorkMode && !workMode) {
    return jsonNoStore(
      { error: "workMode must be REMOTE, HYBRID, or ONSITE." },
      400,
    );
  }

  try {
    const job = await createPastedJob(resolved.value.candidate.id, {
      title,
      company,
      location: asOptionalString(body.location),
      workMode,
      salaryText: asOptionalString(body.salaryText),
      experienceLabel: asOptionalString(body.experienceLabel),
      applyUrl: asOptionalString(body.applyUrl),
      description,
      requiredSkills: asOptionalStringArray(body.requiredSkills),
    });

    return jsonNoStore({ job }, 201);
  } catch (error) {
    return handleRoleSwipeError("POST /api/roleswipe/jobs", error);
  }
}