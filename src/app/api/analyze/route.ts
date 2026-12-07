import { analyzeClientRequest } from "@/lib/ai/analyzer";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
} from "@/lib/security/request";
import { AnalyzeInputSchema } from "@/lib/validators/analysis.schema";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "ai:analyze", 10, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, AnalyzeInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const analysis = await analyzeClientRequest({
      projectName: parsed.data.projectName,
      originalRequest: parsed.data.originalRequest,
    });

    return apiSuccess(analysis, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}
