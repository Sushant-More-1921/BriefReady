import { submitRequirementApproval } from "@/lib/collaboration/repository";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
} from "@/lib/security/request";
import { RequirementApprovalInputSchema } from "@/lib/validators/collaboration.schema";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "client:approval", 40, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, RequirementApprovalInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const result = await submitRequirementApproval({
      token: parsed.data.token,
      requirementId: parsed.data.requirementId,
      decision: parsed.data.decision,
      comment: parsed.data.comment,
      decisionMaker: parsed.data.decisionMaker,
    });

    return apiSuccess(result, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
