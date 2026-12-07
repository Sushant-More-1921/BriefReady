import { GoogleGenAI } from "@google/genai";

export class GeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiConfigError";
  }
}

export class GeminiRateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiRateLimitError";
  }
}

export class GeminiTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiTimeoutError";
  }
}

export class GeminiApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = "GeminiApiError";
    this.statusCode = statusCode;
  }
}

export class GeminiInvalidResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiInvalidResponseError";
  }
}

export interface GeminiGenerateOptions {
  systemPrompt: string;
  userPrompt: string;
  timeoutMs?: number;
  model?: string;
}

export interface GeminiGenerateResult {
  rawText: string;
  modelUsed: string;
}

const DEFAULT_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
const DEFAULT_TIMEOUT_MS = 30000;

export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new GeminiInvalidResponseError("AI returned an empty response.");
  }

  let candidate = trimmed;
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    candidate = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      } catch {
        throw new GeminiInvalidResponseError(
          "AI response could not be parsed as valid JSON."
        );
      }
    }
    throw new GeminiInvalidResponseError(
      "AI response could not be parsed as valid JSON."
    );
  }
}

function getGeminiClient(): GoogleGenAI {
  if (typeof window !== "undefined") {
    throw new GeminiConfigError(
      "Gemini client may only be initialized in server-side code."
    );
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new GeminiConfigError(
      "GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in .env to run AI analysis."
    );
  }
  return new GoogleGenAI({ apiKey });
}

export async function callGeminiStructuredJson(
  options: GeminiGenerateOptions
): Promise<GeminiGenerateResult> {
  const client = getGeminiClient();
  const primaryModel = options.model || DEFAULT_MODEL;
  const candidateModels = Array.from(
    new Set([primaryModel, ...FALLBACK_MODELS])
  );
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const invokeModel = async (model: string): Promise<GeminiGenerateResult> => {
    const timeoutPromise = new Promise<never>((_, reject) => {
      const timer = setTimeout(() => {
        reject(
          new GeminiTimeoutError(
            `AI analysis timed out after ${Math.round(timeoutMs / 1000)}s.`
          )
        );
      }, timeoutMs);
      if (typeof timer.unref === "function") {
        timer.unref();
      }
    });

    const response = await Promise.race([
      client.models.generateContent({
        model,
        contents: options.userPrompt,
        config: {
          systemInstruction: options.systemPrompt,
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
      timeoutPromise,
    ]);

    const rawText = response.text ?? "";
    if (!rawText.trim()) {
      throw new GeminiInvalidResponseError(
        "Gemini returned an empty response body."
      );
    }

    return {
      rawText,
      modelUsed: model,
    };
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

      const message = error instanceof Error ? error.message : String(error);
      const lower = message.toLowerCase();

      if (
        lower.includes("api_key") ||
        lower.includes("api key") ||
        lower.includes("permission_denied") ||
        lower.includes("unauthenticated") ||
        lower.includes("401") ||
        lower.includes("403")
      ) {
        throw new GeminiConfigError(
          "Gemini API authentication failed. Verify that GEMINI_API_KEY is valid."
        );
      }

      if (
        lower.includes("429") ||
        lower.includes("rate limit") ||
        lower.includes("resource_exhausted") ||
        lower.includes("quota")
      ) {
        throw new GeminiRateLimitError(
          "Gemini API rate limit or quota reached. Please wait a moment and try again."
        );
      }

      const isRetryableModelIssue =
        lower.includes("503") ||
        lower.includes("unavailable") ||
        lower.includes("high demand") ||
        lower.includes("overloaded") ||
        lower.includes("404") ||
        lower.includes("not_found");

      if (isRetryableModelIssue && idx < candidateModels.length - 1) {
        continue;
      }

      if (lower.includes("timeout") || lower.includes("aborted")) {
        throw new GeminiTimeoutError("Gemini API request timed out.");
      }

      if (
        lower.includes("503") ||
        lower.includes("unavailable") ||
        lower.includes("high demand") ||
        lower.includes("overloaded")
      ) {
        throw new GeminiApiError(
          "Gemini model is temporarily experiencing high demand. Please try again in a moment.",
          503
        );
      }

      throw new GeminiApiError(
        "Failed to complete AI requirement analysis due to an upstream service error."
      );
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new GeminiApiError(
        "Failed to complete AI requirement analysis due to an upstream service error."
      );
}
