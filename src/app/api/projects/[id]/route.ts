import {
  deleteAuthorizedProject,
  getAuthorizedProject,
  updateAuthorizedProject,
} from "@/lib/projects/repository";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
  requireSession,
} from "@/lib/security/request";
import { UpdateProjectInputSchema } from "@/lib/validators/analysis.schema";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(req: Request, context: RouteContext) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const project = await getAuthorizedProject(id, auth.session.userId);
    return apiSuccess({
      project,
      isDemo: auth.session.authMode === "demo",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(req, "projects:update", 30, 60_000);
  if (rateLimited) return rateLimited;

  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const parsed = await readValidatedJson(req, UpdateProjectInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const project = await updateAuthorizedProject(
      id,
      auth.session.userId,
      parsed.data
    );
    return apiSuccess({ project });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(req, "projects:delete", 20, 60_000);
  if (rateLimited) return rateLimited;

  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    await deleteAuthorizedProject(id, auth.session.userId);
    return apiSuccess({ deleted: true, id });
  } catch (error) {
    return handleRouteError(error);
  }
}
