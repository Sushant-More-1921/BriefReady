import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectNotFoundError } from "@/lib/db";
import { resetRateLimitsForTest } from "@/lib/security/rate-limit";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/security/session";

const { mockIntelRepo } = vi.hoisted(() => ({
  mockIntelRepo: {
    getIntelligenceSummaryForOwner: vi.fn(),
    runAndSaveProjectIntelligence: vi.fn(),
    updateConflictStatus: vi.fn(),
    updateRiskStatus: vi.fn(),
    patchDefinitionOfDone: vi.fn(),
  },
}));

vi.mock("@/lib/intelligence/repository", () => mockIntelRepo);

import {
  GET as conflictsGet,
  PATCH as conflictsPatch,
  POST as conflictsPost,
} from "@/app/api/conflicts/route";
import {
  GET as dodGet,
  PATCH as dodPatch,
  POST as dodPost,
} from "@/app/api/definition-of-done/route";
import {
  GET as intelGet,
  POST as intelPost,
} from "@/app/api/intelligence/route";
import {
  GET as risksGet,
  PATCH as risksPatch,
} from "@/app/api/risks/route";

function makeSessionCookie(userId = "owner-1", email = "owner@example.com") {
  const token = createSessionToken({
    userId,
    email,
    issuedAt: Date.now(),
  });
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`;
}

describe("Module 3 API Routes (Intelligence, Conflicts, Risks, DoD)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitsForTest();
  });

  it("blocks unauthenticated requests across all Module 3 routes", async () => {
    expect(
      (await intelGet(new Request("http://localhost/api/intelligence?projectId=p1"))).status
    ).toBe(401);
    expect(
      (await conflictsGet(new Request("http://localhost/api/conflicts?projectId=p1"))).status
    ).toBe(401);
    expect(
      (await risksGet(new Request("http://localhost/api/risks?projectId=p1"))).status
    ).toBe(401);
    expect(
      (await dodGet(new Request("http://localhost/api/definition-of-done?projectId=p1"))).status
    ).toBe(401);
  });

  it("runs intelligence, updates conflicts & risks, and edits/toggles Definition of Done items", async () => {
    const cookie = makeSessionCookie();

    mockIntelRepo.runAndSaveProjectIntelligence.mockResolvedValueOnce({
      projectId: "p1",
      projectName: "Site",
      analysisId: "a1",
      analysisVersion: 1,
      needsGeneration: false,
      languageAnalysis: { detectedLanguage: "Hindi + English (Mixed)" },
      conflicts: [{ id: "c1", status: "Detected" }],
      conflictMetrics: { total: 1, detected: 1, underReview: 0, resolved: 0, unresolved: 1 },
      risks: [{ id: "r1", status: "Open" }],
      riskMetrics: { total: 1, low: 0, medium: 1, high: 0, open: 1, inProgress: 0, resolved: 0 },
      definitionOfDone: {
        id: "dod1",
        items: [{ id: "item1", status: "Pending" }],
        metrics: { total: 1, completed: 0, pending: 1, percentage: 0 },
      },
    });

    const postIntel = await intelPost(
      new Request("http://localhost/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ projectId: "p1" }),
      })
    );
    expect(postIntel.status).toBe(201);
    const intelJson = await postIntel.json();
    expect(intelJson.data.summary.languageAnalysis.detectedLanguage).toBe(
      "Hindi + English (Mixed)"
    );

    mockIntelRepo.updateConflictStatus.mockResolvedValueOnce({
      id: "c1",
      status: "Resolved",
    });
    const patchConflict = await conflictsPatch(
      new Request("http://localhost/api/conflicts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          projectId: "p1",
          conflictId: "c1",
          status: "Resolved",
          resolutionNote: "Client confirmed login is optional.",
        }),
      })
    );
    expect(patchConflict.status).toBe(200);

    mockIntelRepo.updateRiskStatus.mockResolvedValueOnce({
      id: "r1",
      status: "In Progress",
    });
    const patchRisk = await risksPatch(
      new Request("http://localhost/api/risks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          projectId: "p1",
          riskId: "r1",
          status: "In Progress",
        }),
      })
    );
    expect(patchRisk.status).toBe(200);

    mockIntelRepo.patchDefinitionOfDone.mockResolvedValueOnce({
      id: "dod1",
      items: [{ id: "item1", status: "Completed" }],
      metrics: { total: 1, completed: 1, pending: 0, percentage: 100 },
    });
    const toggleDod = await dodPatch(
      new Request("http://localhost/api/definition-of-done", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          action: "toggle",
          projectId: "p1",
          itemId: "item1",
          status: "Completed",
        }),
      })
    );
    expect(toggleDod.status).toBe(200);
    const dodJson = await toggleDod.json();
    expect(dodJson.data.definitionOfDone.metrics.percentage).toBe(100);

    // Invalid action validation
    const invalidDod = await dodPatch(
      new Request("http://localhost/api/definition-of-done", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          action: "edit",
          projectId: "p1",
          itemId: "item1",
          criterion: "x",
        }),
      })
    );
    expect(invalidDod.status).toBe(400);

    // Missing project -> 404
    mockIntelRepo.runAndSaveProjectIntelligence.mockRejectedValueOnce(
      new ProjectNotFoundError("Project not found.")
    );
    const notFoundConflicts = await conflictsPost(
      new Request("http://localhost/api/conflicts", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ projectId: "missing" }),
      })
    );
    expect(notFoundConflicts.status).toBe(404);

    mockIntelRepo.runAndSaveProjectIntelligence.mockResolvedValueOnce({
      definitionOfDone: { id: "dod1", items: [], metrics: { total: 0, completed: 0, pending: 0, percentage: 0 } },
    });
    const postDod = await dodPost(
      new Request("http://localhost/api/definition-of-done", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ projectId: "p1" }),
      })
    );
    expect(postDod.status).toBe(201);
  });
});
