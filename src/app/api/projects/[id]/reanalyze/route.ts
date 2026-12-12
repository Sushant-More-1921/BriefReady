import { analyzeClientRequest } from "@/lib/ai/analyzer";
import {
  addAuthorizedAnalysisVersion,
  getAuthorizedProject,
  updateAuthorizedProject,
} from "@/lib/projects/repository";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
  requireSession,
} from "@/lib/security/request";
import {
  normalizeClientRequest,
  ReanalyzeInputSchema,
} from "@/lib/validators/analysis.schema";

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

    // Preserve verified Confirmed/Unclear/Missing findings, questions, brief, and checklist
    // identically when the client request text has not changed.
    if (
      existing.latestAnalysis &&
      normalizeClientRequest(originalRequest) ===
        normalizeClientRequest(existing.originalRequest)
    ) {
      const resultProject =
        parsed.data.projectName && projectName !== existing.name
          ? await updateAuthorizedProject(id, auth.session.userId, {
              name: projectName,
            })
          : existing;

      return apiSuccess({ project: resultProject, unchanged: true }, 200);
    }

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

    return apiSuccess({ project: updatedProject, unchanged: false }, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
