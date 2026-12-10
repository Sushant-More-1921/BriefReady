import { migrateGuestProjectsForUser } from "@/lib/auth/migration";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
  requireAuthenticatedSession,
} from "@/lib/security/request";
import { MigrateGuestProjectsSchema } from "@/lib/validators/auth.schema";

export async function POST(req: Request) {
  const auth = requireAuthenticatedSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "projects:migrate", 10, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, MigrateGuestProjectsSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const migration = await migrateGuestProjectsForUser({
      userId: auth.session.userId,
      projects: parsed.data.projects,
    });

    return apiSuccess({ migration });
  } catch (error) {
    return handleRouteError(error);
  }
}
