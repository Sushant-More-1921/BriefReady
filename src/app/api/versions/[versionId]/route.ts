import {
  apiError,
  apiSuccess,
  handleRouteError,
} from "@/lib/security/api-response";
import { requireSession } from "@/lib/security/request";
import { getRequestVersionDetail } from "@/lib/versions/repository";

interface RouteContext {
  params: Promise<{ versionId: string }>;
}

export async function GET(req: Request, context: RouteContext) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { versionId } = await context.params;
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    if (!projectId) {
      return apiError(
        "VALIDATION_ERROR",
        "projectId query parameter is required.",
        400
      );
    }

    const detail = await getRequestVersionDetail({
      projectId,
      versionId,
      userId: auth.session.userId,
    });

    return apiSuccess(detail);
  } catch (error) {
    return handleRouteError(error);
  }
}
