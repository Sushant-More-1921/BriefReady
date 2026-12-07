import { analyzeClientRequest } from "@/lib/ai/analyzer";
import {
  addAuthorizedAnalysisVersion,
  getAuthorizedProject,
} from "@/lib/projects/repository";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
  requireSession,
} from "@/lib/security/request";
import { ReanalyzeInputSchema } from "@/lib/validators/analysis.schema";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(req, "projects:reanalyze", 10, 60_000);
  if (rateLimited) return rateLimited;

  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const parsed = await readValidatedJson(req, ReanalyzeInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const existing = await getAuthorizedProject(id, auth.session.userId);
    const projectName = parsed.data.projectName ?? existing.name;
    const originalRequest =
      parsed.data.originalRequest ?? existing.originalRequest;

    const analysis = await analyzeClientRequest({
      projectName,
      originalRequest,
    });

    const updatedProject = await addAuthorizedAnalysisVersion({
      projectId: id,
      userId: auth.session.userId,
      analysis,
      updatedName: parsed.data.projectName,
      updatedOriginalRequest: parsed.data.originalRequest,
    });

    return apiSuccess({ project: updatedProject }, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
