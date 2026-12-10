import { getDecisionHistoryForOwner } from "@/lib/collaboration/repository";
import {
  apiError,
  apiSuccess,
  handleRouteError,
} from "@/lib/security/api-response";
import { requireSession } from "@/lib/security/request";

export async function GET(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    if (!projectId) {
      return apiError(
        "VALIDATION_ERROR",
        "projectId query parameter is required.",
        400
      );
    }

    const history = await getDecisionHistoryForOwner({
      projectId,
      userId: auth.session.userId,
    });

    return apiSuccess(history);
  } catch (error) {
    return handleRouteError(error);
  }
}
