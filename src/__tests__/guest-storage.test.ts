import { beforeEach, describe, expect, it } from "vitest";
import {
  addGuestAnalysisVersion,
  createGuestProject,
  deleteGuestProject,
  getAppUsageMode,
  getGuestProjectById,
  getGuestProjects,
  getGuestProjectSummaries,
  getUnmigratedGuestProjects,
  GUEST_PROJECTS_STORAGE_KEY,
  markGuestProjectsAsMigrated,
  patchGuestChecklist,
  saveGuestBrief,
  setAppUsageMode,
  updateGuestProject,
} from "@/lib/guest/storage";
import type { ValidatedAnalysisResult } from "@/types/analysis";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

const sampleAnalysis: ValidatedAnalysisResult = {
  projectOverview: "E-Commerce website with product catalog.",
  findings: [
    {
      id: "f-1",
      title: "Product pages",
      category: "deliverable",
      status: "confirmed",
      description: "Client requested product pages.",
      evidence: { quote: "product pages" },
      priority: "high",
      verification: {
        status: "verified",
        verified: true,
        originalStatus: "confirmed",
        reason: "Exact match",
        matchType: "exact",
        matchedRange: { start: 0, end: 13 },
      },
    },
  ],
  questions: [],
  brief: {
    projectName: "E-Commerce Website",
    projectOverview: "E-Commerce website with product catalog.",
    objectives: ["Online product showcase"],
    confirmedScope: ["Product pages"],
    deliverables: ["Product pages"],
    technicalRequirements: ["To be confirmed"],
    timeline: "To be confirmed",
    budget: "To be confirmed",
    responsibilities: ["To be confirmed"],
    dependencies: ["To be confirmed"],
    acceptanceCriteria: ["To be confirmed"],
    unresolvedDecisions: ["Timeline"],
    disclaimer: "Review first.",
  },
  checklistDraft: [
    {
      id: "chk-1",
      title: "Product pages",
      description: "Client requested product pages.",
      completed: false,
      sourceFindingId: "f-1",
    },
  ],
  verificationSummary: {
    totalFindings: 1,
    confirmedCount: 1,
    unclearCount: 0,
    missingCount: 0,
    verifiedCount: 1,
    flaggedCount: 0,
    downgradedCount: 0,
  },
  modelUsed: "openai/gpt-oss-120b",
  analyzedAt: new Date().toISOString(),
};

describe("Module 4: Guest Mode localStorage Store", () => {
  beforeEach(() => {
    const localStorage = createMemoryStorage();
    (globalThis as unknown as { window: { localStorage: Storage } }).window = {
      localStorage,
    };
  });

  it("creates, reads, edits, versions, and deletes guest projects in localStorage", () => {
    setAppUsageMode("guest");
    expect(getAppUsageMode()).toBe("guest");

    const created = createGuestProject({
      name: "E-Commerce Website",
      originalRequest: "Build a website with product pages.",
      analysis: sampleAnalysis,
    });

    expect(created.id).toMatch(/^guest_/);
    expect(getGuestProjects()).toHaveLength(1);
    expect(getGuestProjectSummaries()[0].counts.confirmed).toBe(1);

    // Edit brief
    const savedAnalysis = saveGuestBrief(created.id, {
      ...sampleAnalysis.brief,
      timeline: "July 2026",
    });
    expect(savedAnalysis?.brief.timeline).toBe("July 2026");

    // Patch checklist
    const itemsAfterAdd = patchGuestChecklist(created.id, {
      action: "add",
      title: "QA testing",
      description: "Browser checks",
    });
    expect(itemsAfterAdd).toHaveLength(2);
    const itemsAfterToggle = patchGuestChecklist(created.id, {
      action: "update",
      itemId: itemsAfterAdd![0].id,
      completed: true,
    });
    expect(itemsAfterToggle![0].completed).toBe(true);

    // Rename & add v2 analysis
    updateGuestProject(created.id, { name: "E-Commerce Portal" });
    const v2 = addGuestAnalysisVersion(created.id, {
      analysis: sampleAnalysis,
      updatedOriginalRequest:
        "Build a website with product pages and contact form.",
    });
    expect(v2?.analyses).toHaveLength(2);
    expect(v2?.latestAnalysis?.version).toBe(2);

    // Verify localStorage raw persistence
    const raw = globalThis.window.localStorage.getItem(GUEST_PROJECTS_STORAGE_KEY);
    expect(raw).toContain("E-Commerce Portal");
    expect(getGuestProjectById(created.id)?.name).toBe("E-Commerce Portal");

    // Track migration status without deleting local data prematurely
    expect(getUnmigratedGuestProjects()).toHaveLength(1);
    markGuestProjectsAsMigrated([created.id]);
    expect(getUnmigratedGuestProjects()).toHaveLength(0);
    expect(getGuestProjects()).toHaveLength(1);

    // Delete
    expect(deleteGuestProject(created.id)).toBe(true);
    expect(getGuestProjects()).toHaveLength(0);
  });
});
