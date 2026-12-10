import {
  extractJsonFromText,
  GeminiApiError,
  GeminiConfigError,
  GeminiInvalidResponseError,
  GeminiRateLimitError,
  GeminiTimeoutError,
  type GeminiGenerateOptions,
  type GeminiGenerateResult,
} from "./gemini";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_GROQ_MODEL =
  process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";
const GROQ_FALLBACK_MODELS = [
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b",
];
const DEFAULT_TIMEOUT_MS = 20000;

interface GroqChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
}

function getGroqApiKey(): string {
  if (typeof window !== "undefined") {
    throw new GeminiConfigError(
      "Groq client may only be initialized in server-side code."
    );
  }
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey || apiKey === "your_groq_api_key_here") {
    throw new GeminiConfigError(
      "GROQ_API_KEY is not configured on the server."
    );
  }
  return apiKey;
}

/**
 * Calls Groq's OpenAI-compatible chat completions endpoint and validates
 * that the returned content is non-empty, parseable JSON.
 */
export async function callGroqStructuredJson(
  options: GeminiGenerateOptions,
  fetchImpl: typeof fetch = fetch
): Promise<GeminiGenerateResult> {
  const apiKey = getGroqApiKey();
  const primaryModel = options.model || DEFAULT_GROQ_MODEL;
  const candidateModels = Array.from(
    new Set([primaryModel, ...GROQ_FALLBACK_MODELS])
  );
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const invokeModel = async (model: string): Promise<GeminiGenerateResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
    if (typeof timer.unref === "function") {
      timer.unref();
    }

    try {
      const response = await fetchImpl(GROQ_API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: options.systemPrompt },
            { role: "user", content: options.userPrompt },
          ],
          temperature: 0.1,
          ...(model.startsWith("openai/gpt-oss-")
            ? { reasoning_effort: "low" }
            : {}),
          response_format: { type: "json_object" },
        }),
        signal: controller.signal,
      });

      const payloadText = await response.text();
      let payload: GroqChatCompletionResponse | null = null;
      if (payloadText) {
        try {
          payload = JSON.parse(payloadText) as GroqChatCompletionResponse;
        } catch {
          payload = null;
        }
      }

      if (!response.ok) {
        const errMsg =
          payload?.error?.message ||
          payloadText ||
          `Groq API returned HTTP ${response.status}`;

        if (response.status === 401 || response.status === 403) {
          throw new GeminiConfigError(
            "Groq API authentication failed. Verify that GROQ_API_KEY is valid."
          );
        }
        if (response.status === 429) {
          throw new GeminiRateLimitError(
            "Groq API rate limit or quota reached."
          );
        }
        if (response.status === 408 || response.status === 504) {
          throw new GeminiTimeoutError("Groq API request timed out.");
        }
        throw new GeminiApiError(errMsg, response.status);
      }

      const rawText = payload?.choices?.[0]?.message?.content ?? "";
      if (!rawText.trim()) {
        throw new GeminiInvalidResponseError(
          "Groq returned an empty response body."
        );
      }

      // Ensure Groq produced valid JSON before accepting it over the fallback.
      extractJsonFromText(rawText);

      return {
        rawText,
        modelUsed: model,
      };
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "AbortError" ||
          error.message.toLowerCase().includes("aborted"))
      ) {
        throw new GeminiTimeoutError(
          `Groq AI analysis timed out after ${Math.round(timeoutMs / 1000)}s.`
        );
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };

  let lastError: unknown;

  for (let idx = 0; idx < candidateModels.length; idx += 1) {
    const model = candidateModels[idx];
    try {
      return await invokeModel(model);
    } catch (error) {
      lastError = error;

      if (
        error instanceof GeminiConfigError ||
        error instanceof GeminiTimeoutError ||
        error instanceof GeminiInvalidResponseError ||
        error instanceof GeminiRateLimitError
      ) {
        throw error;
      }

      const statusCode =
        error instanceof GeminiApiError ? error.statusCode : undefined;
      const lower = (
        error instanceof Error ? error.message : String(error)
      ).toLowerCase();

      const isRetryableModelIssue =
        statusCode === 400 ||
        statusCode === 404 ||
        statusCode === 503 ||
        lower.includes("model_not_found") ||
        lower.includes("not found") ||
        lower.includes("overloaded") ||
        lower.includes("unavailable");

      if (isRetryableModelIssue && idx < candidateModels.length - 1) {
        continue;
      }

      throw error instanceof GeminiApiError
        ? error
        : new GeminiApiError(
            "Failed to complete Groq AI requirement analysis due to an upstream service error."
          );
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new GeminiApiError(
        "Failed to complete Groq AI requirement analysis due to an upstream service error."
      );
}
