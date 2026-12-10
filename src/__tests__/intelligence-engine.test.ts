import { describe, expect, it, vi } from "vitest";
import { analyzeClientRequest } from "@/lib/ai/analyzer";
import {
  buildDeterministicIntelligence,
  generateProjectIntelligence,
} from "@/lib/intelligence/engine";
import { detectClientRequestLanguage } from "@/lib/intelligence/language";
import type { VerifiedFinding } from "@/types/analysis";

function makeFinding(
  overrides: Partial<VerifiedFinding> & Pick<VerifiedFinding, "id" | "title">
): VerifiedFinding {
  return {
    category: "feature",
    status: "confirmed",
    description: overrides.description ?? overrides.title,
    evidence: overrides.evidence ?? null,
    priority: "high",
    verification: {
      status: overrides.evidence ? "verified" : "not_applicable",
      verified: true,
      originalStatus: overrides.status ?? "confirmed",
      reason: "Test",
      matchType: overrides.evidence ? "exact" : "not_applicable",
      matchedRange: null,
    },
    ...overrides,
  };
}

describe("Module 3: Multilingual Language Detection", () => {
  it("detects English, Hindi, Marathi, mixed Hindi-English, mixed Marathi-English, and unsupported input", () => {
    const en = detectClientRequestLanguage(
      "Build a website with product pages and a contact form."
    );
    expect(en.detectedLanguage).toBe("English");
    expect(en.supported).toBe(true);
    expect(en.isMixedLanguage).toBe(false);

    const hi = detectClientRequestLanguage(
      "मुझे एक वेबसाइट चाहिए जिसमें प्रोडक्ट पेज और कॉन्टैक्ट फॉर्म हो।"
    );
    expect(hi.primaryLanguage).toBe("Hindi");
    expect(hi.supported).toBe(true);
    expect(hi.isMixedLanguage).toBe(false);

    const mr = detectClientRequestLanguage(
      "मला अशी वेबसाइट पाहिजे ज्यामध्ये प्रॉडक्ट पेज आणि कॉन्टॅक्ट फॉर्म असेल."
    );
    expect(mr.primaryLanguage).toBe("Marathi");
    expect(mr.supported).toBe(true);
    expect(mr.isMixedLanguage).toBe(false);

    const hinglish = detectClientRequestLanguage(
      "Mujhe ek modern website chahiye with product pages aur contact form."
    );
    expect(hinglish.detectedLanguage).toBe("Hindi + English (Mixed)");
    expect(hinglish.isMixedLanguage).toBe(true);
    expect(hinglish.supported).toBe(true);

    const minglish = detectClientRequestLanguage(
      "Mala ek modern website pahije with product pages ani contact form."
    );
    expect(minglish.detectedLanguage).toBe("Marathi + English (Mixed)");
    expect(minglish.isMixedLanguage).toBe(true);
    expect(minglish.supported).toBe(true);

    const unsupported = detectClientRequestLanguage("こんにちは、ウェブサイトが必要です");
    expect(unsupported.supported).toBe(false);
    expect(unsupported.primaryLanguage).toBe("Unsupported");
    expect(unsupported.warningMessage).toBeTruthy();

    const empty = detectClientRequestLanguage("   ");
    expect(empty.supported).toBe(false);
  });

  it("preserves verbatim Hindi/Marathi source quotations separately from translatedQuote in analyzeClientRequest", async () => {
    const hindiRequest =
      "मुझे एक वेबसाइट चाहिए जिसमें प्रोडक्ट पेज और कॉन्टैक्ट फॉर्म हो।";

    const mockCaller = vi.fn().mockResolvedValue({
      modelUsed: "openai/gpt-oss-120b",
      rawText: JSON.stringify({
        projectOverview: "Build a website with product pages and a contact form.",
        findings: [
          {
            id: "f-1",
            title: "Website with product pages",
            category: "deliverable",
            status: "confirmed",
            description: "Client requested a website with product pages.",
            evidence: { quote: "वेबसाइट चाहिए जिसमें प्रोडक्ट पेज" },
            translatedQuote: "want a website with product pages",
            priority: "high",
          },
          {
            id: "f-2",
            title: "Contact form",
            category: "feature",
            status: "confirmed",
            description: "Client requested a contact form.",
            evidence: { quote: "कॉन्टैक्ट फॉर्म" },
            translatedQuote: "contact form",
            priority: "high",
          },
          {
            id: "f-3",
            title: "Project timeline",
            category: "timeline",
            status: "missing",
            description: "No launch date specified.",
            importanceReason: "Needed for scheduling.",
            evidence: null,
            priority: "medium",
          },
        ],
        questions: [],
      }),
    });

    const result = await analyzeClientRequest({
      projectName: "Hindi Website",
      originalRequest: hindiRequest,
      aiCaller: mockCaller,
    });

    expect(result.languageAnalysis?.primaryLanguage).toBe("Hindi");
    expect(result.findings[0].verification.verified).toBe(true);
    expect(result.findings[0].evidence?.quote).toBe(
      "वेबसाइट चाहिए जिसमें प्रोडक्ट पेज"
    );
    expect(result.findings[0].translatedQuote).toBe(
      "want a website with product pages"
    );
  });
});

describe("Module 3: Conflict Detection, Risk Identification & Definition of Done", () => {
  it("detects genuine contradictions without flagging unrelated complementary requirements", () => {
    const request =
      "Website must be accessible to everyone without login. Every visitor must log in before accessing the website. Also include product pages and a contact form.";
    const findings: VerifiedFinding[] = [
      makeFinding({
        id: "f-1",
        title: "Public access without login",
        description: "Website must be accessible to everyone without login.",
        evidence: { quote: "accessible to everyone without login" },
      }),
      makeFinding({
        id: "f-2",
        title: "Mandatory visitor login",
        description: "Every visitor must log in before accessing the website.",
        evidence: { quote: "Every visitor must log in before accessing the website" },
      }),
      makeFinding({
        id: "f-3",
        title: "Product pages",
        category: "deliverable",
        description: "Display product pages.",
        evidence: { quote: "product pages" },
      }),
      makeFinding({
        id: "f-4",
        title: "Contact form",
        category: "deliverable",
        description: "Include a contact form.",
        evidence: { quote: "contact form" },
      }),
    ];

    const intel = buildDeterministicIntelligence({
      originalRequest: request,
      findings,
    });

    expect(intel.conflicts).toHaveLength(1);
    expect(intel.conflicts[0].requirementAId).toBe("f-1");
    expect(intel.conflicts[0].requirementBId).toBe("f-2");
    expect(intel.conflicts[0].severity).toBe("High");
    expect(intel.conflicts[0].requirementAQuote).toBe(
      "accessible to everyone without login"
    );
    // Complementary product pages & contact form are NOT flagged as conflicts
    expect(
      intel.conflicts.some(
        (c) => c.requirementAId === "f-3" || c.requirementBId === "f-4"
      )
    ).toBe(false);
  });

  it("strips unverified conflict quotes, marks unclear DoD items as needing clarification, and avoids invented criteria", async () => {
    const request =
      "Build a modern website with product pages and a contact form.";
    const findings: VerifiedFinding[] = [
      makeFinding({
        id: "f-1",
        title: "Product pages",
        category: "deliverable",
        status: "confirmed",
        description: "Product pages are required.",
        evidence: { quote: "product pages" },
      }),
      makeFinding({
        id: "f-2",
        title: "Visual style",
        category: "design",
        status: "unclear",
        description: "'Modern' design direction is unclear.",
        clarificationNote: "Need reference links.",
        evidence: { quote: "modern" },
      }),
    ];

    const mockCaller = vi.fn().mockResolvedValue({
      modelUsed: "qwen/qwen3.8-27b",
      rawText: JSON.stringify({
        conflicts: [],
        risks: [
          {
            title: "Unclear visual direction",
            description: "Modern design term is subjective.",
            relatedFindingId: "f-2",
            relatedRequirement: "Visual style",
            evidenceOrReason: "Client used ambiguous word 'modern'.",
            riskLevel: "Medium",
            mitigation: "Share 2-3 reference designs before UI work.",
          },
        ],
        definitionOfDoneSummary: "Completion criteria for confirmed scope.",
        definitionOfDoneItems: [
          {
            sourceFindingId: "f-1",
            relatedRequirement: "Product pages",
            criterion: "Product pages render product details accurately.",
            needsClarification: false,
          },
          {
            sourceFindingId: "f-2",
            relatedRequirement: "Visual style",
            criterion: "Clarification needed on visual style references.",
            needsClarification: false,
          },
        ],
      }),
    });

    const result = await generateProjectIntelligence({
      projectName: "Site",
      originalRequest: request,
      findings,
      aiCaller: mockCaller,
    });

    expect(result.conflicts).toHaveLength(0);
    expect(result.risks).toHaveLength(1);
    expect(result.definitionOfDoneItems).toHaveLength(2);
    expect(result.definitionOfDoneItems[0].needsClarification).toBe(false);
    // Even if AI set needsClarification=false on an unclear finding, engine enforces true
    expect(result.definitionOfDoneItems[1].needsClarification).toBe(true);
  });
});
