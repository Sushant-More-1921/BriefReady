import {
  callGeminiStructuredJson,
  GeminiConfigError,
  type GeminiGenerateOptions,
  type GeminiGenerateResult,
} from "./gemini";
import { callGroqStructuredJson } from "./groq";

export interface AiProviderHandlers {
  groqCaller?: (options: GeminiGenerateOptions) => Promise<GeminiGenerateResult>;
  geminiCaller?: (
    options: GeminiGenerateOptions
  ) => Promise<GeminiGenerateResult>;
}

/**
 * Tries Groq first and falls back to Gemini if Groq fails for any reason.
 * All provider selection and fallback happens strictly on the server.
 */
export async function callAiStructuredJson(
  options: GeminiGenerateOptions,
  handlers: AiProviderHandlers = {}
): Promise<GeminiGenerateResult> {
  const groqCaller = handlers.groqCaller ?? callGroqStructuredJson;
  const geminiCaller = handlers.geminiCaller ?? callGeminiStructuredJson;

  let groqError: unknown;
  try {
    return await groqCaller(options);
  } catch (error) {
    groqError = error;
    const reason = error instanceof Error ? error.message : String(error);
    console.warn("[BriefReady AI] Groq failed, falling back to Gemini:", {
      name: error instanceof Error ? error.name : "UnknownError",
      reason,
    });
  }

  try {
    return await geminiCaller(options);
  } catch (geminiError) {
    // If Gemini is simply unconfigured while Groq had a runtime failure,
    // surface the Groq error so the root cause is not masked.
    if (
      geminiError instanceof GeminiConfigError &&
      !(groqError instanceof GeminiConfigError)
    ) {
      throw groqError;
    }
    throw geminiError;
  }
}
