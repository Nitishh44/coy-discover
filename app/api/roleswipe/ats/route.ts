import {
  listResumeScans,
  runAndSaveAtsScan,
} from "@/lib/roleswipe/ats-service";
import {
  asOptionalString,
  handleRoleSwipeError,
  jsonNoStore,
  readJsonObject,
  resolveCandidateFromRequest,
} from "@/lib/roleswipe/request-context";

export async function GET(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit");
  let limit = 10;
  if (rawLimit !== null) {
    const parsed = Number.parseInt(rawLimit, 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 30) {
      return jsonNoStore(
        { error: "limit must be an integer between 1 and 30." },
        400,
      );
    }
    limit = parsed;
  }

  try {
    const scans = await listResumeScans(resolved.value.candidate.id, limit);
    return jsonNoStore({ scans });
  } catch (error) {
    return handleRoleSwipeError("GET /api/roleswipe/ats", error);
  }
}

export async function POST(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  const body = await readJsonObject(request);
  if (!body) {
    return jsonNoStore({ error: "Invalid JSON body." }, 400);
  }

  let pageCount: number | undefined;
  if (body.pageCount !== undefined) {
    if (
      typeof body.pageCount !== "number" ||
      !Number.isInteger(body.pageCount) ||
      body.pageCount < 1 ||
      body.pageCount > 20
    ) {
      return jsonNoStore(
        { error: "pageCount must be an integer between 1 and 20." },
        400,
      );
    }
    pageCount = body.pageCount;
  }

  try {
    const { scan, stats } = await runAndSaveAtsScan(
      resolved.value.candidate.id,
      {
        jobId: asOptionalString(body.jobId),
        targetRole: asOptionalString(body.targetRole),
        jobDescription: asOptionalString(body.jobDescription),
        resumeTextOverride: asOptionalString(body.resumeText),
        pageCount,
      },
    );

    return jsonNoStore({ scan, stats }, 201);
  } catch (error) {
    return handleRoleSwipeError("POST /api/roleswipe/ats", error);
  }
}