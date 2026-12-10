import {
  createOrRotateSharedBrief,
  getCollaborationSummaryForOwner,
  revokeSharedBrief,
} from "@/lib/collaboration/repository";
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
  CreateShareInputSchema,
  RevokeShareInputSchema,
} from "@/lib/validators/collaboration.schema";

export async function GET(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    const analysisId = url.searchParams.get("analysisId")?.trim() || undefined;

    if (!projectId) {
      return apiError("VALIDATION_ERROR", "projectId query parameter is required.", 400);
    }

    const summary = await getCollaborationSummaryForOwner({
      projectId,
      userId: auth.session.userId,
      analysisId,
    });

    return apiSuccess({ summary });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "share:create", 20, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, CreateShareInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const share = await createOrRotateSharedBrief({
      projectId: parsed.data.projectId,
      userId: auth.session.userId,
      analysisId: parsed.data.analysisId,
      expiresInDays: parsed.data.expiresInDays,
    });

    return apiSuccess({ share }, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "share:revoke", 20, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, RevokeShareInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const result = await revokeSharedBrief({
      projectId: parsed.data.projectId,
      userId: auth.session.userId,
      shareId: parsed.data.shareId,
    });

    return apiSuccess(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "share:revoke", 20, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    const shareId = url.searchParams.get("shareId")?.trim() || undefined;

    if (!projectId) {
      return apiError("VALIDATION_ERROR", "projectId query parameter is required.", 400);
    }

    const result = await revokeSharedBrief({
      projectId,
      userId: auth.session.userId,
      shareId,
    });

    return apiSuccess(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
