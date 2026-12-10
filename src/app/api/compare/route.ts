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
import { CompareVersionsInputSchema } from "@/lib/validators/versions.schema";
import { compareTwoRequestVersions } from "@/lib/versions/repository";

export async function GET(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim() ?? "";
    const previousVersionId = url.searchParams.get("from")?.trim() ?? "";
    const currentVersionId = url.searchParams.get("to")?.trim() ?? "";
    const forceRefresh = url.searchParams.get("refresh") === "true";

    const parsed = CompareVersionsInputSchema.safeParse({
      projectId,
      previousVersionId,
      currentVersionId,
      forceRefresh,
    });
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", parsed.error.issues[0]?.message || "Invalid comparison parameters.", 400);
    }

    const result = await compareTwoRequestVersions({
      projectId: parsed.data.projectId,
      userId: auth.session.userId,
      previousVersionId: parsed.data.previousVersionId,
      currentVersionId: parsed.data.currentVersionId,
      forceRefresh: parsed.data.forceRefresh,
    });

    return apiSuccess(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "versions:compare", 20, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, CompareVersionsInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const result = await compareTwoRequestVersions({
      projectId: parsed.data.projectId,
      userId: auth.session.userId,
      previousVersionId: parsed.data.previousVersionId,
      currentVersionId: parsed.data.currentVersionId,
      forceRefresh: parsed.data.forceRefresh,
    });

    return apiSuccess(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
