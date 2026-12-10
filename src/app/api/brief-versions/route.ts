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
import { CreateBriefVersionInputSchema } from "@/lib/validators/versions.schema";
import {
  createManualBriefVersion,
  listAndCompareBriefVersions,
} from "@/lib/versions/repository";

export async function GET(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    const fromBriefVersionId = url.searchParams.get("from")?.trim() || undefined;
    const toBriefVersionId = url.searchParams.get("to")?.trim() || undefined;

    if (!projectId) {
      return apiError(
        "VALIDATION_ERROR",
        "projectId query parameter is required.",
        400
      );
    }

    const result = await listAndCompareBriefVersions({
      projectId,
      userId: auth.session.userId,
      fromBriefVersionId,
      toBriefVersionId,
    });

    return apiSuccess(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "brief-versions:create", 20, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, CreateBriefVersionInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const briefVersion = await createManualBriefVersion({
      projectId: parsed.data.projectId,
      userId: auth.session.userId,
      requestVersionId: parsed.data.requestVersionId,
      brief: parsed.data.brief,
      changeNote: parsed.data.changeNote,
    });

    return apiSuccess({ briefVersion }, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
