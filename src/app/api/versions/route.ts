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
import { CreateRequestVersionInputSchema } from "@/lib/validators/versions.schema";
import {
  createNewRequestVersion,
  listVersionsWorkspace,
} from "@/lib/versions/repository";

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

    const workspace = await listVersionsWorkspace({
      projectId,
      userId: auth.session.userId,
    });
    return apiSuccess({ workspace });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "versions:create", 10, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, CreateRequestVersionInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const result = await createNewRequestVersion({
      projectId: parsed.data.projectId,
      userId: auth.session.userId,
      userEmail: auth.session.email,
      updatedRequest: parsed.data.updatedRequest,
      projectName: parsed.data.projectName,
    });

    return apiSuccess(result, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
