import type { SavedJobStatus } from "@/generated/prisma/client";
import {
  asOptionalString,
  handleRoleSwipeError,
  jsonNoStore,
  readJsonObject,
  resolveCandidateFromRequest,
} from "@/lib/roleswipe/request-context";
import { updateSavedJob } from "@/lib/roleswipe/service";
import { removeSavedJob } from "@/lib/roleswipe/service";

const VALID_SAVED_STATUSES = new Set<string>([
  "SAVED",
  "APPLIED",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
]);

type RouteContext = {
  params: Promise<{ jobId: string }>;
};

export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  const { jobId } = await context.params;
  const cleanedJobId = jobId.trim();
  if (!cleanedJobId) {
    return jsonNoStore({ error: "jobId is required." }, 400);
  }

  const body = await readJsonObject(request);
  if (!body) {
    return jsonNoStore({ error: "Invalid JSON body." }, 400);
  }

  let status: SavedJobStatus | undefined;
  if (body.status !== undefined) {
    const rawStatus = asOptionalString(body.status)?.trim().toUpperCase();
    if (!rawStatus || !VALID_SAVED_STATUSES.has(rawStatus)) {
      return jsonNoStore(
        {
          error: "status must be SAVED, APPLIED, INTERVIEW, OFFER, or REJECTED.",
        },
        400,
      );
    }
    status = rawStatus as SavedJobStatus;
  }

  if (body.notes !== undefined && typeof body.notes !== "string") {
    return jsonNoStore({ error: "notes must be a string." }, 400);
  }
  if (
    body.outreachDraft !== undefined &&
    typeof body.outreachDraft !== "string"
  ) {
    return jsonNoStore({ error: "outreachDraft must be a string." }, 400);
  }

  try {
    const savedJob = await updateSavedJob(
      resolved.value.candidate.id,
      cleanedJobId,
      {
        status,
        notes: asOptionalString(body.notes),
        outreachDraft: asOptionalString(body.outreachDraft),
      },
    );
    return jsonNoStore({ savedJob });
  } catch (error) {
    return handleRoleSwipeError("PATCH /api/roleswipe/saved/[jobId]", error);
  }
}
export async function DELETE(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  const { jobId } = await context.params;
  const cleanedJobId = jobId.trim();
  if (!cleanedJobId) {
    return jsonNoStore({ error: "jobId is required." }, 400);
  }

  try {
    const removed = await removeSavedJob(
      resolved.value.candidate.id,
      cleanedJobId,
    );
    if (!removed) {
      return jsonNoStore({ error: "Saved job not found." }, 404);
    }
    return jsonNoStore({ removed: true, jobId: cleanedJobId });
  } catch (error) {
    return handleRoleSwipeError("DELETE /api/roleswipe/saved/[jobId]", error);
  }
}