import { getSharedBriefForClient } from "@/lib/collaboration/repository";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import { enforceRateLimit } from "@/lib/security/request";

interface RouteContext {
  params: Promise<{ token: string }>;
}

export async function GET(req: Request, context: RouteContext) {
  const rateLimited = enforceRateLimit(req, "share:view", 60, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const { token } = await context.params;
    const sharedBrief = await getSharedBriefForClient(token);
    return apiSuccess({ sharedBrief });
  } catch (error) {
    return handleRouteError(error);
  }
}
