import { submitClientResponse } from "@/lib/collaboration/repository";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
} from "@/lib/security/request";
import { ClientResponseInputSchema } from "@/lib/validators/collaboration.schema";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "client:response", 30, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, ClientResponseInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const response = await submitClientResponse({
      token: parsed.data.token,
      questionId: parsed.data.questionId,
      responseText: parsed.data.responseText,
      responderName: parsed.data.responderName,
    });

    return apiSuccess({ response }, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
