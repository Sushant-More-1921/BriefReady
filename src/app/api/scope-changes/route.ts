import {
  apiError,
  apiSuccess,
  handleRouteError,
} from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
  requireSession,
} from "@/lib/security/request";
import { UpdateScopeChangeReviewSchema } from "@/lib/validators/versions.schema";
import {
  listScopeChangesForOwner,
  updateScopeChangeReviewStatus,
} from "@/lib/versions/repository";

export async function GET(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    const comparisonId = url.searchParams.get("comparisonId")?.trim() || undefined;

    if (!projectId) {
      return apiError(
        "VALIDATION_ERROR",
        "projectId query parameter is required.",
        400
      );
    }

    const scopeChanges = await listScopeChangesForOwner({
      projectId,
      userId: auth.session.userId,
      comparisonId,
    });

    return apiSuccess({ scopeChanges });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "scope:review", 30, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, UpdateScopeChangeReviewSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const scopeChange = await updateScopeChangeReviewStatus({
      projectId: parsed.data.projectId,
      userId: auth.session.userId,
      scopeChangeId: parsed.data.scopeChangeId,
      reviewStatus: parsed.data.reviewStatus,
    });

    return apiSuccess({ scopeChange });
  } catch (error) {
    return handleRouteError(error);
  }
}
