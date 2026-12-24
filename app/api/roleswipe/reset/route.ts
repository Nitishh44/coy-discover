import {
  handleRoleSwipeError,
  jsonNoStore,
  resolveCandidateFromRequest,
} from "@/lib/roleswipe/request-context";
import { resetCandidateSwipes } from "@/lib/roleswipe/service";

export async function POST(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  try {
    await resetCandidateSwipes(resolved.value.candidate.id);
    return jsonNoStore({ ok: true });
  } catch (error) {
    return handleRoleSwipeError("POST /api/roleswipe/reset", error);
  }
}