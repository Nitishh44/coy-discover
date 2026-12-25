import {
  handleRoleSwipeError,
  jsonNoStore,
  resolveCandidateFromRequest,
} from "@/lib/roleswipe/request-context";
import { getDashboardStats } from "@/lib/roleswipe/service";

export async function GET(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  try {
    const stats = await getDashboardStats(resolved.value.candidate.id);
    return jsonNoStore({
      candidate: resolved.value.candidate,
      stats,
    });
  } catch (error) {
    return handleRoleSwipeError("GET /api/roleswipe/dashboard", error);
  }
}