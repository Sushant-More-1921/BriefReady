import { saveAuthorizedBrief } from "@/lib/projects/repository";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
  requireSession,
} from "@/lib/security/request";
import { ProjectBriefSchema } from "@/lib/validators/analysis.schema";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(req: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(req, "projects:brief", 30, 60_000);
  if (rateLimited) return rateLimited;

  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const parsed = await readValidatedJson(req, ProjectBriefSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const analysis = await saveAuthorizedBrief(
      id,
      auth.session.userId,
      parsed.data
    );
    return apiSuccess({ analysis, brief: analysis.brief });
  } catch (error) {
    return handleRouteError(error);
  }
}
