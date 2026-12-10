import {
  getIntelligenceSummaryForOwner,
  runAndSaveProjectIntelligence,
  updateRiskStatus,
} from "@/lib/intelligence/repository";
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
import {
  IntelligenceRunInputSchema,
  UpdateRiskStatusSchema,
} from "@/lib/validators/intelligence.schema";

export async function GET(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    const analysisId = url.searchParams.get("analysisId")?.trim() || undefined;
    if (!projectId) {
      return apiError(
        "VALIDATION_ERROR",
        "projectId query parameter is required.",
        400
      );
    }

    const summary = await getIntelligenceSummaryForOwner({
      projectId,
      userId: auth.session.userId,
      analysisId,
    });

    return apiSuccess({
      risks: summary.risks,
      metrics: summary.riskMetrics,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "risks:run", 15, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, IntelligenceRunInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const summary = await runAndSaveProjectIntelligence({
      projectId: parsed.data.projectId,
      userId: auth.session.userId,
      analysisId: parsed.data.analysisId,
      forceRefresh: parsed.data.forceRefresh,
    });

    return apiSuccess(
      {
        risks: summary.risks,
        metrics: summary.riskMetrics,
      },
      201
    );
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "risks:update", 30, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, UpdateRiskStatusSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const risk = await updateRiskStatus({
      projectId: parsed.data.projectId,
      userId: auth.session.userId,
      riskId: parsed.data.riskId,
      status: parsed.data.status,
    });

    return apiSuccess({ risk });
  } catch (error) {
    return handleRouteError(error);
  }
}
