import type { SavedJobStatus } from "@/generated/prisma/client";
import {
  handleRoleSwipeError,
  jsonNoStore,
  resolveCandidateFromRequest,
} from "@/lib/roleswipe/request-context";
import { getSavedJobs } from "@/lib/roleswipe/service";

const VALID_SAVED_STATUSES = new Set<string>([
  "SAVED",
  "APPLIED",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
]);

export async function GET(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  const url = new URL(request.url);
  const rawStatus = url.searchParams.get("status")?.trim();
  let status: SavedJobStatus | undefined;

  if (rawStatus) {
    const upper = rawStatus.toUpperCase();
    if (!VALID_SAVED_STATUSES.has(upper)) {
      return jsonNoStore(
        {
          error: "status must be SAVED, APPLIED, INTERVIEW, OFFER, or REJECTED.",
        },
        400,
      );
    }
    status = upper as SavedJobStatus;
  }

  try {
    const savedJobs = await getSavedJobs(resolved.value.candidate.id, status);
    return jsonNoStore({ savedJobs });
  } catch (error) {
    return handleRoleSwipeError("GET /api/roleswipe/saved", error);
  }
}