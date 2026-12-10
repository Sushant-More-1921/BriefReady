import { beforeEach, describe, expect, it, vi } from "vitest";
import { DuplicateSubmissionError } from "@/lib/collaboration/errors";
import { ProjectNotFoundError } from "@/lib/db";
import { resetRateLimitsForTest } from "@/lib/security/rate-limit";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/security/session";

const { mockVersionsRepo } = vi.hoisted(() => ({
  mockVersionsRepo: {
    listVersionsWorkspace: vi.fn(),
    getRequestVersionDetail: vi.fn(),
    createNewRequestVersion: vi.fn(),
    compareTwoRequestVersions: vi.fn(),
    listScopeChangesForOwner: vi.fn(),
    updateScopeChangeReviewStatus: vi.fn(),
    listAndCompareBriefVersions: vi.fn(),
    createManualBriefVersion: vi.fn(),
  },
}));

vi.mock("@/lib/versions/repository", () => mockVersionsRepo);

import {
  GET as briefVersionsGet,
  POST as briefVersionsPost,
} from "@/app/api/brief-versions/route";
import {
  GET as compareGet,
  POST as comparePost,
} from "@/app/api/compare/route";
import {
  GET as scopeGet,
  PATCH as scopePatch,
} from "@/app/api/scope-changes/route";
import { GET as versionDetailGet } from "@/app/api/versions/[versionId]/route";
import {
  GET as versionsGet,
  POST as versionsPost,
} from "@/app/api/versions/route";

function makeSessionCookie(userId = "owner-1", email = "owner@example.com") {
  const token = createSessionToken({
    userId,
    email,
    issuedAt: Date.now(),
  });
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`;
}

describe("Module 2 API Routes (Versions, Compare, Scope Changes, Brief Versions)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitsForTest();
  });

  it("blocks unauthenticated access across all Module 2 routes", async () => {
    expect(
      (await versionsGet(new Request("http://localhost/api/versions?projectId=p1"))).status
    ).toBe(401);
    expect(
      (
        await versionsPost(
          new Request("http://localhost/api/versions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ projectId: "p1", updatedRequest: "Build a website now." }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await compareGet(
          new Request("http://localhost/api/compare?projectId=p1&from=v1&to=v2")
        )
      ).status
    ).toBe(401);
    expect(
      (await scopeGet(new Request("http://localhost/api/scope-changes?projectId=p1"))).status
    ).toBe(401);
    expect(
      (
        await briefVersionsGet(
          new Request("http://localhost/api/brief-versions?projectId=p1")
        )
      ).status
    ).toBe(401);
  });

  it("validates request version creation, handles duplicates, and returns version detail", async () => {
    const cookie = makeSessionCookie();

    // Too short
    const shortRes = await versionsPost(
      new Request("http://localhost/api/versions", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ projectId: "p1", updatedRequest: "hi" }),
      })
    );
    expect(shortRes.status).toBe(400);

    // Duplicate
    mockVersionsRepo.createNewRequestVersion.mockRejectedValueOnce(
      new DuplicateSubmissionError("Matches latest version")
    );
    const dupRes = await versionsPost(
      new Request("http://localhost/api/versions", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          projectId: "p1",
          updatedRequest: "Build a website with product pages.",
        }),
      })
    );
    expect(dupRes.status).toBe(409);

    // Valid creation
    mockVersionsRepo.createNewRequestVersion.mockResolvedValueOnce({
      version: { id: "rv-2", versionNumber: 2 },
      briefVersion: { id: "bv-2", versionNumber: 2 },
      comparison: { id: "cmp-1", addedCount: 1 },
      scopeChanges: [{ id: "sc-1", changeType: "Added" }],
    });
    const okRes = await versionsPost(
      new Request("http://localhost/api/versions", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          projectId: "p1",
          updatedRequest: "Build a website with product pages and blog.",
        }),
      })
    );
    expect(okRes.status).toBe(201);

    // Detail missing version -> 404
    mockVersionsRepo.getRequestVersionDetail.mockRejectedValueOnce(
      new ProjectNotFoundError("Request version not found.")
    );
    const missingDetail = await versionDetailGet(
      new Request("http://localhost/api/versions/missing?projectId=p1", {
        headers: { cookie },
      }),
      { params: Promise.resolve({ versionId: "missing" }) }
    );
    expect(missingDetail.status).toBe(404);
  });

  it("compares two versions, updates scope review status, and compares brief versions", async () => {
    const cookie = makeSessionCookie();

    // Same version IDs rejected
    const sameRes = await comparePost(
      new Request("http://localhost/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          projectId: "p1",
          previousVersionId: "rv-1",
          currentVersionId: "rv-1",
        }),
      })
    );
    expect(sameRes.status).toBe(400);

    mockVersionsRepo.compareTwoRequestVersions.mockResolvedValueOnce({
      comparison: { id: "cmp-1", addedCount: 2, removedCount: 0 },
      briefDiff: { totalChangedFields: 1 },
    });
    const cmpRes = await compareGet(
      new Request("http://localhost/api/compare?projectId=p1&from=rv-1&to=rv-2", {
        headers: { cookie },
      })
    );
    expect(cmpRes.status).toBe(200);

    mockVersionsRepo.updateScopeChangeReviewStatus.mockResolvedValueOnce({
      id: "sc-1",
      reviewStatus: "Reviewed",
    });
    const patchScope = await scopePatch(
      new Request("http://localhost/api/scope-changes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          projectId: "p1",
          scopeChangeId: "sc-1",
          reviewStatus: "Reviewed",
        }),
      })
    );
    expect(patchScope.status).toBe(200);

    mockVersionsRepo.createManualBriefVersion.mockResolvedValueOnce({
      id: "bv-3",
      versionNumber: 3,
    });
    const postBrief = await briefVersionsPost(
      new Request("http://localhost/api/brief-versions", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          projectId: "p1",
          requestVersionId: "rv-2",
          changeNote: "Owner review snapshot",
          brief: {
            projectName: "Site",
            projectOverview: "Overview",
            objectives: ["Objective"],
            confirmedScope: ["Scope"],
            deliverables: ["Deliverable"],
            technicalRequirements: ["To be confirmed"],
            timeline: "To be confirmed",
            budget: "To be confirmed",
            responsibilities: ["To be confirmed"],
            dependencies: ["To be confirmed"],
            acceptanceCriteria: ["To be confirmed"],
            unresolvedDecisions: ["None"],
            disclaimer: "Disclaimer",
          },
        }),
      })
    );
    expect(postBrief.status).toBe(201);
  });
});
