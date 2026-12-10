import { describe, expect, it, vi } from "vitest";
import {
  compareRequestVersions,
  computeBriefDiff,
  verifyAndNormalizeComparison,
} from "@/lib/versions/comparator";
import type { ProjectBrief, VerifiedFinding } from "@/types/analysis";

function makeFinding(
  overrides: Partial<VerifiedFinding> & Pick<VerifiedFinding, "id" | "title">
): VerifiedFinding {
  return {
    category: "deliverable",
    status: "confirmed",
    description: overrides.description ?? `${overrides.title} requirement`,
    evidence: overrides.evidence ?? null,
    priority: "high",
    verification: {
      status: overrides.evidence ? "verified" : "not_applicable",
      verified: true,
      originalStatus: overrides.status ?? "confirmed",
      reason: "Test fixture",
      matchType: overrides.evidence ? "exact" : "not_applicable",
      matchedRange: null,
    },
    ...overrides,
  };
}

describe("Module 2: Comparison & Scope Change Verification", () => {
  const prevReq =
    "Build a marketing website with product pages, a blog section, and a contact form.";
  const currReq =
    "Build a marketing website with 12 product pages, customer login, and remove the blog section.";

  const prevFindings: VerifiedFinding[] = [
    makeFinding({
      id: "f-1",
      title: "Marketing website",
      description: "Client requested a marketing website.",
      evidence: { quote: "marketing website" },
    }),
    makeFinding({
      id: "f-2",
      title: "Product pages",
      description: "Client requested product pages.",
      evidence: { quote: "product pages" },
    }),
    makeFinding({
      id: "f-3",
      title: "Blog section",
      description: "Client requested a blog section.",
      evidence: { quote: "blog section" },
    }),
    makeFinding({
      id: "f-4",
      title: "Contact form",
      description: "Client requested a contact form.",
      evidence: { quote: "contact form" },
    }),
  ];

  const currFindings: VerifiedFinding[] = [
    makeFinding({
      id: "f-1",
      title: "Marketing website",
      description: "Client requested a marketing website.",
      evidence: { quote: "marketing website" },
    }),
    makeFinding({
      id: "f-2",
      title: "Product pages",
      description: "Client specified 12 product pages.",
      evidence: { quote: "12 product pages" },
    }),
    makeFinding({
      id: "f-5",
      title: "Customer login",
      category: "feature",
      description: "Client added customer login.",
      evidence: { quote: "customer login" },
    }),
  ];

  it("verifies Added, explicitly Removed, Modified, Unchanged, and downgrades silent omissions to Needs Review", async () => {
    const mockAiCaller = vi.fn().mockResolvedValue({
      modelUsed: "openai/gpt-oss-120b",
      rawText: JSON.stringify({
        summaryText: "Added customer login, sized product pages to 12, and removed blog.",
        items: [
          {
            previousFindingId: "f-1",
            currentFindingId: "f-1",
            title: "Marketing website",
            category: "deliverable",
            status: "Unchanged",
            classification: "Minor Wording",
            impactType: "No Scope Impact",
            previousRequirement: "Client requested a marketing website.",
            updatedRequirement: "Client requested a marketing website.",
            explanation: "No change.",
            previousQuote: "marketing website",
            updatedQuote: "marketing website",
            affectedDeliverables: [],
            needsOwnerReview: false,
            explicitlyRemoved: false,
          },
          {
            previousFindingId: "f-2",
            currentFindingId: "f-2",
            title: "Product pages",
            category: "deliverable",
            status: "Modified",
            classification: "Scope Change",
            impactType: "Changes Deliverable",
            previousRequirement: "Client requested product pages.",
            updatedRequirement: "Client specified 12 product pages.",
            explanation: "Quantity defined as 12 product pages.",
            previousQuote: "product pages",
            updatedQuote: "12 product pages",
            affectedDeliverables: ["Product pages"],
            needsOwnerReview: false,
            explicitlyRemoved: false,
          },
          {
            previousFindingId: "f-3",
            currentFindingId: null,
            title: "Blog section",
            category: "deliverable",
            status: "Removed",
            classification: "Scope Change",
            impactType: "Removes Work",
            previousRequirement: "Client requested a blog section.",
            updatedRequirement: null,
            explanation: "Client explicitly requested removing the blog section.",
            previousQuote: "blog section",
            updatedQuote: "remove the blog section",
            affectedDeliverables: ["Blog section"],
            needsOwnerReview: false,
            explicitlyRemoved: true,
          },
          {
            previousFindingId: "f-4",
            currentFindingId: null,
            title: "Contact form",
            category: "deliverable",
            // AI tries to call silent omission "Removed" without quote
            status: "Removed",
            classification: "Scope Change",
            impactType: "Removes Work",
            previousRequirement: "Client requested a contact form.",
            updatedRequirement: null,
            explanation: "Not mentioned in updated request.",
            previousQuote: "contact form",
            updatedQuote: null,
            affectedDeliverables: ["Contact form"],
            needsOwnerReview: false,
            explicitlyRemoved: false,
          },
          {
            previousFindingId: null,
            currentFindingId: "f-5",
            title: "Customer login",
            category: "feature",
            status: "Added",
            classification: "Scope Change",
            impactType: "Adds Work",
            previousRequirement: null,
            updatedRequirement: "Client added customer login.",
            explanation: "New customer login feature requested.",
            previousQuote: null,
            updatedQuote: "customer login",
            affectedDeliverables: ["Customer login"],
            needsOwnerReview: false,
            explicitlyRemoved: false,
          },
        ],
      }),
    });

    const result = await compareRequestVersions({
      previous: {
        versionNumber: 1,
        requestText: prevReq,
        findings: prevFindings,
      },
      current: {
        versionNumber: 2,
        requestText: currReq,
        findings: currFindings,
      },
      aiCaller: mockAiCaller,
    });

    expect(result.unchangedCount).toBe(1);
    expect(result.modifiedCount).toBe(1);
    expect(result.removedCount).toBe(1); // Only Blog section
    expect(result.addedCount).toBe(1);
    expect(result.needsReviewCount).toBe(1); // Contact form downgraded from Removed -> Needs Review

    const contactForm = result.items.find((i) => i.title === "Contact form");
    expect(contactForm?.status).toBe("Needs Review");
    expect(contactForm?.classification).toBe("Ambiguous Review");
    expect(contactForm?.needsOwnerReview).toBe(true);
  });

  it("strips fabricated AI quotes and flags items for owner review", () => {
    const result = verifyAndNormalizeComparison(
      { versionNumber: 1, requestText: prevReq, findings: prevFindings },
      { versionNumber: 2, requestText: currReq, findings: currFindings },
      "Summary",
      [
        {
          previousFindingId: "f-1",
          currentFindingId: "f-1",
          title: "Marketing website",
          status: "Modified",
          classification: "Scope Change",
          impactType: "Changes Deliverable",
          previousRequirement: "Marketing site",
          updatedRequirement: "Enterprise portal",
          explanation: "Changed.",
          previousQuote: "hallucinated quote not in v1",
          updatedQuote: "hallucinated quote not in v2",
          needsOwnerReview: false,
          explicitlyRemoved: false,
        },
      ]
    );

    const first = result.items[0];
    expect(first.previousQuote).toBeNull();
    expect(first.updatedQuote).toBeNull();
    expect(first.previousQuoteVerified).toBe(false);
    expect(first.updatedQuoteVerified).toBe(false);
    expect(first.needsOwnerReview).toBe(true);
  });

  it("falls back cleanly to deterministic comparison when AI fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const failingCaller = vi.fn().mockRejectedValue(new Error("Upstream down"));

    const result = await compareRequestVersions({
      previous: {
        versionNumber: 1,
        requestText: prevReq,
        findings: prevFindings,
      },
      current: {
        versionNumber: 2,
        requestText: currReq,
        findings: currFindings,
      },
      aiCaller: failingCaller,
    });

    expect(result.addedCount).toBe(1);
    expect(result.removedCount).toBe(1); // Blog section detected via explicit removal signal
    expect(result.needsReviewCount).toBeGreaterThanOrEqual(1); // Contact form omission
    expect(result.unchangedCount).toBe(1);
  });

  it("computes ProjectBrief diffs across scalar and list sections", () => {
    const baseBrief: ProjectBrief = {
      projectName: "Acme Site",
      projectOverview: "Marketing site.",
      objectives: ["Launch online presence"],
      confirmedScope: ["Product pages", "Blog section"],
      deliverables: ["Product pages", "Blog section"],
      technicalRequirements: ["To be confirmed"],
      timeline: "To be confirmed",
      budget: "$5,000",
      responsibilities: ["To be confirmed"],
      dependencies: ["To be confirmed"],
      acceptanceCriteria: ["To be confirmed"],
      unresolvedDecisions: ["Launch date"],
      disclaimer: "Review first.",
    };

    const nextBrief: ProjectBrief = {
      ...baseBrief,
      timeline: "June 30, 2026",
      confirmedScope: ["Product pages", "Customer login"],
      deliverables: ["Product pages", "Customer login"],
    };

    const diff = computeBriefDiff({
      previousBriefVersionId: "bv-1",
      currentBriefVersionId: "bv-2",
      previousVersionNumber: 1,
      currentVersionNumber: 2,
      previousBrief: baseBrief,
      currentBrief: nextBrief,
    });

    expect(diff.totalChangedFields).toBe(3); // timeline, confirmedScope, deliverables
    const timelineDiff = diff.scalarDiffs.find((s) => s.field === "timeline");
    expect(timelineDiff?.changed).toBe(true);
    const delivDiff = diff.listDiffs.find((l) => l.field === "deliverables");
    expect(delivDiff?.added).toEqual(["Customer login"]);
    expect(delivDiff?.removed).toEqual(["Blog section"]);
  });
});
