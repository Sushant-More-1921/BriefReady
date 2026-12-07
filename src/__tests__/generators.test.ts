import { describe, expect, it } from "vitest";
import { verifyFindings } from "@/lib/evidence/verifier";
import { generateProjectBrief } from "@/lib/generators/brief";
import {
  calculateChecklistCompletion,
  generateDeliverablesChecklist,
} from "@/lib/generators/checklist";
import { generateClarificationQuestions } from "@/lib/generators/questions";
import type { RawFinding } from "@/types/analysis";

describe("Brief, Question, and Checklist Generators", () => {
  const sourceText =
    "Build a modern website quickly with product pages and contact functionality.";

  const rawFindings: RawFinding[] = [
    {
      id: "f1",
      title: "Website",
      category: "deliverable",
      status: "confirmed",
      description: "A website must be built.",
      evidence: { quote: "website" },
      priority: "high",
    },
    {
      id: "f2",
      title: "Product pages",
      category: "deliverable",
      status: "confirmed",
      description: "Product pages are required.",
      evidence: { quote: "product pages" },
      priority: "high",
    },
    {
      id: "f3",
      title: "Contact functionality",
      category: "feature",
      status: "confirmed",
      description: "Contact functionality is required.",
      evidence: { quote: "contact functionality" },
      priority: "medium",
    },
    {
      id: "f4",
      title: "Unverified E-commerce Checkout",
      category: "deliverable",
      status: "confirmed",
      description: "Assumed checkout.",
      evidence: { quote: "shopping cart and checkout" },
      priority: "high",
    },
    {
      id: "f5",
      title: "Visual direction",
      category: "design",
      status: "unclear",
      description: "Term 'modern' is subjective.",
      clarificationNote: "Ask for style references.",
      evidence: { quote: "modern" },
      priority: "medium",
    },
    {
      id: "f6",
      title: "Launch date",
      category: "timeline",
      status: "missing",
      description: "Launch date is not stated.",
      importanceReason: "Needed to plan sprint schedule.",
      evidence: null,
      priority: "high",
    },
    {
      id: "f7",
      title: "Budget",
      category: "budget",
      status: "missing",
      description: "No budget provided.",
      importanceReason: "Needed to determine scope feasibility.",
      evidence: null,
      priority: "high",
    },
  ];

  const { findings } = verifyFindings(rawFindings, sourceText);

  it("generates brief using only verified confirmed scope and marks missing timeline/budget as 'To be confirmed'", () => {
    const brief = generateProjectBrief(
      "Product Showcase Site",
      "Client wants a website with product pages and contact functionality.",
      findings
    );

    expect(brief.projectName).toBe("Product Showcase Site");
    expect(brief.timeline).toBe("To be confirmed");
    expect(brief.budget).toBe("To be confirmed");
    expect(brief.deliverables.some((d) => d.includes("Website"))).toBe(true);
    expect(brief.deliverables.some((d) => d.includes("Product pages"))).toBe(
      true
    );
    expect(brief.deliverables.some((d) => d.includes("Checkout"))).toBe(false);
    expect(brief.confirmedScope.some((d) => d.includes("Checkout"))).toBe(
      false
    );
    expect(
      brief.unresolvedDecisions.some((u) => u.includes("Launch date"))
    ).toBe(true);
  });

  it("generates deliverables checklist strictly from verified confirmed deliverables", () => {
    const checklist = generateDeliverablesChecklist(findings);
    const titles = checklist.map((i) => i.title);

    expect(titles).toContain("Website");
    expect(titles).toContain("Product pages");
    expect(titles).not.toContain("Unverified E-commerce Checkout");
    expect(titles).not.toContain("Launch date");
    expect(titles).not.toContain("Visual direction");

    const stats = calculateChecklistCompletion([
      { completed: true },
      { completed: false },
      { completed: true },
    ]);
    expect(stats).toEqual({ total: 3, completed: 2, percentage: 67 });
  });

  it("generates deduplicated prioritized questions and skips questions targeting confirmed findings", () => {
    const questions = generateClarificationQuestions(findings, [
      {
        id: "q1",
        question: "Do they need product pages?",
        priority: "high",
        relatedFindingId: "f2",
      },
      {
        id: "q2",
        question: "What is the required launch date?",
        priority: "high",
        relatedFindingId: "f6",
        relatedRequirement: "Launch date",
        reason: "Required for scheduling.",
      },
      {
        id: "q3",
        question: "What is the required launch date?",
        priority: "medium",
        relatedFindingId: "f6",
      },
    ]);

    expect(questions.some((q) => q.relatedFindingId === "f2")).toBe(false);
    const launchQuestions = questions.filter((q) =>
      q.question.includes("launch date")
    );
    expect(launchQuestions).toHaveLength(1);
    expect(questions[0].priority).toBe("high");
    expect(questions.some((q) => q.relatedFindingId === "f7")).toBe(true);
    expect(questions.some((q) => q.relatedFindingId === "f5")).toBe(true);
  });
});
