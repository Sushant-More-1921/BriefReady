import { getMigratedSourceIdsForUser } from "@/lib/auth/migration";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import { requireAuthenticatedSession } from "@/lib/security/request";

export async function GET(req: Request) {
  const auth = requireAuthenticatedSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const migratedSourceIds = await getMigratedSourceIdsForUser(
      auth.session.userId
    );
    return apiSuccess({ migratedSourceIds });
  } catch (error) {
    return handleRouteError(error);
  }
}
