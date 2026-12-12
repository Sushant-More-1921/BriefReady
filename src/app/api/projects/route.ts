import { analyzeClientRequest } from "@/lib/ai/analyzer";
import {
  createProjectWithAnalysis,
  findOrCreateWorkspaceUser,
  listProjectsForUser,
} from "@/lib/projects/repository";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
  requireSession,
} from "@/lib/security/request";
import {
  attachSessionCookie,
  type SessionPayload,
} from "@/lib/security/session";
import { CreateProjectInputSchema } from "@/lib/validators/analysis.schema";

export async function GET(req: Request) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const projects = await listProjectsForUser(auth.session.userId);
    return apiSuccess({
      projects,
      isDemo: auth.session.authMode === "demo",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "projects:create", 12, 60_000);
  if (rateLimited) return rateLimited;

  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const parsed = await readValidatedJson(req, CreateProjectInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const existingSession = auth.session;
    const [user, analysis] = await Promise.all([
      findOrCreateWorkspaceUser({
        userId: existingSession.userId,
        email: existingSession.email,
      }),
      parsed.data.runAnalysis
        ? analyzeClientRequest({
            projectName: parsed.data.projectName,
            originalRequest: parsed.data.originalRequest,
          })
        : Promise.resolve(null),
    ]);

    const project = await createProjectWithAnalysis({
      userId: user.id,
      name: parsed.data.projectName,
      originalRequest: parsed.data.originalRequest,
      analysis,
    });

    const res = apiSuccess({ project }, 201);
    if (!existingSession || existingSession.userId !== user.id) {
      const payload: SessionPayload = {
        userId: user.id,
        email: user.email,
        issuedAt: Date.now(),
      };
      attachSessionCookie(res, payload);
    }

    return res;
  } catch (error) {
    return handleRouteError(error);
  }
}
