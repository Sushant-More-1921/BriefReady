import { calculateChecklistCompletion } from "@/lib/generators/checklist";
import { patchAuthorizedChecklist } from "@/lib/projects/repository";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
  requireSession,
} from "@/lib/security/request";
import { ChecklistPatchActionSchema } from "@/lib/validators/analysis.schema";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(req: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(req, "projects:checklist", 60, 60_000);
  if (rateLimited) return rateLimited;

  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const parsed = await readValidatedJson(req, ChecklistPatchActionSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const items = await patchAuthorizedChecklist(
      id,
      auth.session.userId,
      parsed.data
    );
    const completion = calculateChecklistCompletion(items);

    return apiSuccess({ items, completion });
  } catch (error) {
    return handleRouteError(error);
  }
}
