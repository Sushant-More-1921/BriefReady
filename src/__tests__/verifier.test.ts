import { describe, expect, it } from "vitest";
import {
  locateQuoteInSource,
  verifyFinding,
  verifyFindings,
} from "@/lib/evidence/verifier";
import type { RawFinding } from "@/types/analysis";

describe("Evidence Verification Engine", () => {
  const sampleRequest =
    "Build a modern website quickly with product pages and contact functionality.";

  it("verifies exact verbatim quotations and computes backend offsets", () => {
    const finding: RawFinding = {
      id: "f-1",
      title: "Product pages",
      category: "deliverable",
      status: "confirmed",
      description: "Client explicitly requested product pages.",
      evidence: { quote: "product pages" },
      priority: "high",
    };

    const verified = verifyFinding(finding, sampleRequest);
    expect(verified.status).toBe("confirmed");
    expect(verified.verification.verified).toBe(true);
    expect(verified.verification.status).toBe("verified");
    expect(verified.verification.matchType).toBe("exact");
    expect(verified.verification.matchedRange).toEqual({
      start: sampleRequest.indexOf("product pages"),
      end: sampleRequest.indexOf("product pages") + "product pages".length,
    });
  });

  it("verifies quotations across normalized line breaks and whitespace", () => {
    const multilineRequest =
      "We need a   client\n  portal with   custom reports.";
    const match = locateQuoteInSource(
      multilineRequest,
      "client portal with custom reports"
    );
    expect(match.matched).toBe(true);
    expect(match.matchType).toBe("normalized");
    expect(match.matchedRange).not.toBeNull();
  });

  it("downgrades Confirmed findings with fabricated/non-existent quotations to Unclear and flags them", () => {
    const hallucinated: RawFinding = {
      id: "f-2",
      title: "Stripe checkout integration",
      category: "feature",
      status: "confirmed",
      description: "Client wants Stripe checkout.",
      evidence: { quote: "Stripe checkout and payment gateway" },
      priority: "high",
    };

    const verified = verifyFinding(hallucinated, sampleRequest);
    expect(verified.status).toBe("unclear");
    expect(verified.verification.verified).toBe(false);
    expect(verified.verification.status).toBe("flagged");
    expect(verified.verification.originalStatus).toBe("confirmed");
    expect(verified.verification.matchType).toBe("not_found");
  });

  it("downgrades Confirmed findings with missing evidence object to Unclear", () => {
    const noEvidence: RawFinding = {
      id: "f-3",
      title: "Website",
      category: "deliverable",
      status: "confirmed",
      description: "Website requested.",
      evidence: null,
      priority: "high",
    };

    const verified = verifyFinding(noEvidence, sampleRequest);
    expect(verified.status).toBe("unclear");
    expect(verified.verification.verified).toBe(false);
    expect(verified.verification.status).toBe("flagged");
    expect(verified.verification.matchType).toBe("missing_evidence");
  });

  it("flags Unclear findings whose cited phrase does not exist in source text", () => {
    const badUnclear: RawFinding = {
      id: "f-4",
      title: "Design style",
      category: "design",
      status: "unclear",
      description: "Visual style unclear.",
      clarificationNote: "Clarify design.",
      evidence: { quote: "futuristic neon theme" },
      priority: "medium",
    };

    const verified = verifyFinding(badUnclear, sampleRequest);
    expect(verified.status).toBe("unclear");
    expect(verified.verification.verified).toBe(false);
    expect(verified.verification.status).toBe("flagged");
  });

  it("strips hallucinated evidence from Missing findings and flags them", () => {
    const badMissing: RawFinding = {
      id: "f-5",
      title: "Launch date",
      category: "timeline",
      status: "missing",
      description: "No launch date specified.",
      evidence: { quote: "quickly" },
      priority: "high",
    };

    const verified = verifyFinding(badMissing, sampleRequest);
    expect(verified.status).toBe("missing");
    expect(verified.evidence).toBeNull();
    expect(verified.verification.status).toBe("flagged");
    expect(verified.verification.verified).toBe(false);
  });

  it("aggregates verification summary counts accurately", () => {
    const findings: RawFinding[] = [
      {
        id: "1",
        title: "Product pages",
        category: "deliverable",
        status: "confirmed",
        description: "Product pages",
        evidence: { quote: "product pages" },
        priority: "high",
      },
      {
        id: "2",
        title: "Assumed checkout",
        category: "feature",
        status: "confirmed",
        description: "Checkout",
        evidence: { quote: "online payments" },
        priority: "high",
      },
      {
        id: "3",
        title: "Modern design",
        category: "design",
        status: "unclear",
        description: "Modern is vague",
        evidence: { quote: "modern" },
        priority: "medium",
      },
      {
        id: "4",
        title: "Budget",
        category: "budget",
        status: "missing",
        description: "No budget provided",
        evidence: null,
        priority: "high",
      },
    ];

    const { summary } = verifyFindings(findings, sampleRequest);
    expect(summary).toEqual({
      totalFindings: 4,
      confirmedCount: 1,
      unclearCount: 2,
      missingCount: 1,
      verifiedCount: 2,
      flaggedCount: 1,
      downgradedCount: 1,
    });
  });
});
