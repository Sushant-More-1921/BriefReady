import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GeminiApiError,
  GeminiConfigError,
  GeminiInvalidResponseError,
  GeminiRateLimitError,
} from "@/lib/ai/gemini";
import { callGroqStructuredJson } from "@/lib/ai/groq";
import { callAiStructuredJson } from "@/lib/ai/provider";

const SAMPLE_OPTIONS = {
  systemPrompt: "Return valid JSON.",
  userPrompt: "Analyze this request.",
};

describe("AI Provider Fallback (Groq -> Gemini)", () => {
  const originalGroqKey = process.env.GROQ_API_KEY;

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.GROQ_API_KEY = "gsk_test_key";
  });

  afterEach(() => {
    if (originalGroqKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = originalGroqKey;
    }
  });

  it("uses Groq first and skips Gemini when Groq succeeds", async () => {
    const groqCaller = vi.fn().mockResolvedValue({
      rawText: '{"ok": true}',
      modelUsed: "llama-3.3-70b-versatile",
    });
    const geminiCaller = vi.fn();

    const result = await callAiStructuredJson(SAMPLE_OPTIONS, {
      groqCaller,
      geminiCaller,
    });

    expect(result).toEqual({
      rawText: '{"ok": true}',
      modelUsed: "llama-3.3-70b-versatile",
    });
    expect(groqCaller).toHaveBeenCalledTimes(1);
    expect(geminiCaller).not.toHaveBeenCalled();
  });

  it("falls back to Gemini when Groq fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const groqCaller = vi
      .fn()
      .mockRejectedValue(new GeminiRateLimitError("Groq rate limit"));
    const geminiCaller = vi.fn().mockResolvedValue({
      rawText: '{"ok": true}',
      modelUsed: "gemini-3.5-flash-lite",
    });

    const result = await callAiStructuredJson(SAMPLE_OPTIONS, {
      groqCaller,
      geminiCaller,
    });

    expect(result).toEqual({
      rawText: '{"ok": true}',
      modelUsed: "gemini-3.5-flash-lite",
    });
    expect(groqCaller).toHaveBeenCalledTimes(1);
    expect(geminiCaller).toHaveBeenCalledTimes(1);
  });

  it("throws Gemini error when both Groq and Gemini fail", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const groqCaller = vi
      .fn()
      .mockRejectedValue(new GeminiRateLimitError("Groq rate limit"));
    const geminiCaller = vi
      .fn()
      .mockRejectedValue(new GeminiApiError("Gemini unavailable", 503));

    await expect(
      callAiStructuredJson(SAMPLE_OPTIONS, { groqCaller, geminiCaller })
    ).rejects.toThrow("Gemini unavailable");
  });

  it("preserves Groq runtime error if Gemini fallback is not configured", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const groqCaller = vi
      .fn()
      .mockRejectedValue(new GeminiRateLimitError("Groq rate limit"));
    const geminiCaller = vi
      .fn()
      .mockRejectedValue(new GeminiConfigError("Missing GEMINI_API_KEY"));

    await expect(
      callAiStructuredJson(SAMPLE_OPTIONS, { groqCaller, geminiCaller })
    ).rejects.toThrow("Groq rate limit");
  });
});

describe("callGroqStructuredJson", () => {
  const originalGroqKey = process.env.GROQ_API_KEY;

  afterEach(() => {
    if (originalGroqKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = originalGroqKey;
    }
  });

  it("throws GeminiConfigError when GROQ_API_KEY is missing", async () => {
    delete process.env.GROQ_API_KEY;
    await expect(callGroqStructuredJson(SAMPLE_OPTIONS)).rejects.toThrow(
      GeminiConfigError
    );
  });

  it("returns rawText and modelUsed on valid JSON response", async () => {
    process.env.GROQ_API_KEY = "gsk_test_key";
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"projectOverview":"Test"}' } }],
        }),
        { status: 200 }
      )
    );

    const result = await callGroqStructuredJson(
      SAMPLE_OPTIONS,
      mockFetch as unknown as typeof fetch
    );

    expect(result).toEqual({
      rawText: '{"projectOverview":"Test"}',
      modelUsed: "llama-3.3-70b-versatile",
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("retries fallback Groq model on 503 and rejects invalid JSON", async () => {
    process.env.GROQ_API_KEY = "gsk_test_key";
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: "Model overloaded" } }),
          { status: 503 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "not valid json" } }],
          }),
          { status: 200 }
        )
      );

    await expect(
      callGroqStructuredJson(
        SAMPLE_OPTIONS,
        mockFetch as unknown as typeof fetch
      )
    ).rejects.toThrow(GeminiInvalidResponseError);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("maps HTTP 429 to GeminiRateLimitError", async () => {
    process.env.GROQ_API_KEY = "gsk_test_key";
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { message: "Rate limit exceeded" } }),
        { status: 429 }
      )
    );

    await expect(
      callGroqStructuredJson(
        SAMPLE_OPTIONS,
        mockFetch as unknown as typeof fetch
      )
    ).rejects.toThrow(GeminiRateLimitError);
  });
});
