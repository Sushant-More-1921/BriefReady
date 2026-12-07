import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  GeminiConfigError,
  GeminiInvalidResponseError,
  GeminiRateLimitError,
  GeminiTimeoutError,
} from "@/lib/ai/gemini";
import { ProjectForbiddenError, ProjectNotFoundError } from "@/lib/db";
import { resetRateLimitsForTest } from "@/lib/security/rate-limit";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/security/session";

const { mockAnalyzeClientRequest, mockRepo } = vi.hoisted(() => ({
  mockAnalyzeClientRequest: vi.fn(),
  mockRepo: {
    findOrCreateWorkspaceUser: vi.fn(),
    listProjectsForUser: vi.fn(),
    createProjectWithAnalysis: vi.fn(),
    getAuthorizedProject: vi.fn(),
    updateAuthorizedProject: vi.fn(),
    deleteAuthorizedProject: vi.fn(),
    saveAuthorizedBrief: vi.fn(),
    patchAuthorizedChecklist: vi.fn(),
    addAuthorizedAnalysisVersion: vi.fn(),
  },
}));

vi.mock("@/lib/ai/analyzer", () => ({
  analyzeClientRequest: (...args: unknown[]) =>
    mockAnalyzeClientRequest(...args),
}));

vi.mock("@/lib/projects/repository", () => mockRepo);

import { POST as analyzePost } from "@/app/api/analyze/route";
import { PATCH as briefPatch } from "@/app/api/projects/[id]/brief/route";
import { PATCH as checklistPatch } from "@/app/api/projects/[id]/checklist/route";
import { GET as exportGet } from "@/app/api/projects/[id]/export/route";
import { POST as reanalyzePost } from "@/app/api/projects/[id]/reanalyze/route";
import {
  DELETE as projectDelete,
  GET as projectGet,
  PATCH as projectPatch,
} from "@/app/api/projects/[id]/route";
import {
  GET as projectsGet,
  POST as projectsPost,
} from "@/app/api/projects/route";

function makeSessionCookie(userId = "user-1", email = "user1@example.com") {
  const token = createSessionToken({
    userId,
    email,
    issuedAt: Date.now(),
  });
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`;
}

describe("API Routes, Validation, Security & Authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitsForTest();
  });

  it("rejects tampered session tokens", () => {
    const token = createSessionToken({
      userId: "user-1",
      email: "user1@example.com",
      issuedAt: 1000,
    });
    expect(verifySessionToken(token)?.userId).toBe("user-1");
    expect(verifySessionToken(`${token}tampered`)).toBeNull();
    expect(verifySessionToken("invalid.token")).toBeNull();
  });

  it("validates empty, short, and long inputs on POST /api/analyze", async () => {
    const emptyRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectName: "", originalRequest: "" }),
      })
    );
    expect(emptyRes.status).toBe(400);

    const shortRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectName: "Hi",
          originalRequest: "Too short",
        }),
      })
    );
    expect(shortRes.status).toBe(400);

    const longRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectName: "Long Request",
          originalRequest: "a".repeat(16000),
        }),
      })
    );
    expect(longRes.status).toBe(400);
  });

  it("rejects oversized payloads (> 64 KB) and invalid JSON", async () => {
    const bigRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "x".repeat(70 * 1024),
      })
    );
    expect(bigRes.status).toBe(413);

    const badJsonRes = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{not-json",
      })
    );
    expect(badJsonRes.status).toBe(400);
  });

  it("maps Gemini config, timeout, rate limit, and malformed response errors cleanly", async () => {
    const makeValidReq = () =>
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectName: "Test Site",
          originalRequest: "Build a website with product pages.",
        }),
      });

    mockAnalyzeClientRequest.mockRejectedValueOnce(
      new GeminiConfigError("Missing API key")
    );
    expect((await analyzePost(makeValidReq())).status).toBe(503);

    mockAnalyzeClientRequest.mockRejectedValueOnce(
      new GeminiTimeoutError("Timed out")
    );
    expect((await analyzePost(makeValidReq())).status).toBe(504);

    mockAnalyzeClientRequest.mockRejectedValueOnce(
      new GeminiRateLimitError("Rate limited")
    );
    expect((await analyzePost(makeValidReq())).status).toBe(429);

    mockAnalyzeClientRequest.mockRejectedValueOnce(
      new GeminiInvalidResponseError("Malformed JSON")
    );
    expect((await analyzePost(makeValidReq())).status).toBe(502);
  });

  it("enforces rate limiting on /api/analyze", async () => {
    mockAnalyzeClientRequest.mockResolvedValue({
      projectOverview: "Summary",
      findings: [],
      questions: [],
      brief: {},
      checklistDraft: [],
      verificationSummary: {},
      modelUsed: "gemini-2.5-flash",
      analyzedAt: new Date().toISOString(),
    });

    for (let i = 0; i < 10; i += 1) {
      const ok = await analyzePost(
        new Request("http://localhost/api/analyze", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "203.0.113.5",
          },
          body: JSON.stringify({
            projectName: "Site",
            originalRequest: "Build a website with contact form.",
          }),
        })
      );
      expect(ok.status).toBe(200);
    }

    const blocked = await analyzePost(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "203.0.113.5",
        },
        body: JSON.stringify({
          projectName: "Site",
          originalRequest: "Build a website with contact form.",
        }),
      })
    );
    expect(blocked.status).toBe(429);
  });

  it("enforces 401 unauthorized on protected project routes without session cookie", async () => {
    const ctx = { params: Promise.resolve({ id: "proj-1" }) };

    expect(
      (await projectsGet(new Request("http://localhost/api/projects"))).status
    ).toBe(401);
    expect(
      (
        await projectGet(
          new Request("http://localhost/api/projects/proj-1"),
          ctx
        )
      ).status
    ).toBe(401);
    expect(
      (
        await projectDelete(
          new Request("http://localhost/api/projects/proj-1", {
            method: "DELETE",
          }),
          ctx
        )
      ).status
    ).toBe(401);
    expect(
      (
        await briefPatch(
          new Request("http://localhost/api/projects/proj-1/brief", {
            method: "PATCH",
          }),
          ctx
        )
      ).status
    ).toBe(401);
    expect(
      (
        await checklistPatch(
          new Request("http://localhost/api/projects/proj-1/checklist", {
            method: "PATCH",
          }),
          ctx
        )
      ).status
    ).toBe(401);
    expect(
      (
        await reanalyzePost(
          new Request("http://localhost/api/projects/proj-1/reanalyze", {
            method: "POST",
          }),
          ctx
        )
      ).status
    ).toBe(401);
    expect(
      (
        await exportGet(
          new Request("http://localhost/api/projects/proj-1/export"),
          ctx
        )
      ).status
    ).toBe(401);
  });

  it("returns 403 when accessing another user's project and 404 when missing", async () => {
    const cookie = makeSessionCookie("user-2", "user2@example.com");
    const ctx = { params: Promise.resolve({ id: "proj-1" }) };

    mockRepo.getAuthorizedProject.mockRejectedValueOnce(
      new ProjectForbiddenError()
    );
    const forbiddenRes = await projectGet(
      new Request("http://localhost/api/projects/proj-1", {
        headers: { cookie },
      }),
      ctx
    );
    expect(forbiddenRes.status).toBe(403);

    mockRepo.getAuthorizedProject.mockRejectedValueOnce(
      new ProjectNotFoundError()
    );
    const notFoundRes = await projectGet(
      new Request("http://localhost/api/projects/proj-1", {
        headers: { cookie },
      }),
      ctx
    );
    expect(notFoundRes.status).toBe(404);
  });

  it("creates, updates, re-analyzes (versioned), edits brief, updates checklist, and exports markdown", async () => {
    const cookie = makeSessionCookie("user-1", "owner@example.com");
    const sampleAnalysis = {
      projectOverview: "Website with product pages.",
      findings: [
        {
          id: "f-1",
          title: "Product pages",
          category: "deliverable",
          status: "confirmed",
          description: "Requested product pages.",
          evidence: { quote: "product pages" },
          priority: "high",
          verification: {
            status: "verified",
            verified: true,
            originalStatus: "confirmed",
            reason: "Verified.",
            matchType: "exact",
            matchedRange: { start: 0, end: 13 },
          },
        },
      ],
      questions: [],
      brief: {
        projectName: "My Project",
        projectOverview: "Website with product pages.",
        objectives: ["To be confirmed"],
        confirmedScope: ["Product pages"],
        deliverables: ["Product pages"],
        technicalRequirements: ["To be confirmed"],
        timeline: "To be confirmed",
        budget: "To be confirmed",
        responsibilities: ["To be confirmed"],
        dependencies: ["To be confirmed"],
        acceptanceCriteria: ["To be confirmed"],
        unresolvedDecisions: [],
        disclaimer: "AI findings require human review.",
      },
      checklistDraft: [
        {
          id: "checklist-1",
          title: "Product pages",
          description: "Requested product pages.",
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
      modelUsed: "gemini-2.5-flash",
      analyzedAt: new Date().toISOString(),
    };

    const sampleProject = {
      id: "proj-1",
      userId: "user-1",
      name: "My Project",
      originalRequest: "Build a website with product pages.",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      analyses: [
        {
          id: "an-1",
          projectId: "proj-1",
          version: 1,
          projectOverview: sampleAnalysis.projectOverview,
          findings: sampleAnalysis.findings,
          questions: sampleAnalysis.questions,
          brief: sampleAnalysis.brief,
          verificationSummary: sampleAnalysis.verificationSummary,
          modelUsed: "gemini-2.5-flash",
          createdAt: new Date().toISOString(),
        },
      ],
      latestAnalysis: {
        id: "an-1",
        projectId: "proj-1",
        version: 1,
        projectOverview: sampleAnalysis.projectOverview,
        findings: sampleAnalysis.findings,
        questions: sampleAnalysis.questions,
        brief: sampleAnalysis.brief,
        verificationSummary: sampleAnalysis.verificationSummary,
        modelUsed: "gemini-2.5-flash",
        createdAt: new Date().toISOString(),
      },
      checklistItems: [
        {
          id: "chk-1",
          projectId: "proj-1",
          title: "Product pages",
          description: "Requested product pages.",
          completed: true,
          sourceFindingId: "f-1",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    };

    mockRepo.findOrCreateWorkspaceUser.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
    });
    mockAnalyzeClientRequest.mockResolvedValue(sampleAnalysis);
    mockRepo.createProjectWithAnalysis.mockResolvedValue(sampleProject);

    const createRes = await projectsPost(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          projectName: "My Project",
          originalRequest: "Build a website with product pages.",
        }),
      })
    );
    expect(createRes.status).toBe(201);

    const ctx = { params: Promise.resolve({ id: "proj-1" }) };

    mockRepo.updateAuthorizedProject.mockResolvedValue({
      ...sampleProject,
      name: "Renamed Project",
    });
    const patchRes = await projectPatch(
      new Request("http://localhost/api/projects/proj-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ name: "Renamed Project" }),
      }),
      ctx
    );
    expect(patchRes.status).toBe(200);

    mockRepo.saveAuthorizedBrief.mockResolvedValue(
      sampleProject.latestAnalysis
    );
    const saveBriefRes = await briefPatch(
      new Request("http://localhost/api/projects/proj-1/brief", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify(sampleAnalysis.brief),
      }),
      ctx
    );
    expect(saveBriefRes.status).toBe(200);

    mockRepo.patchAuthorizedChecklist.mockResolvedValue(
      sampleProject.checklistItems
    );
    const checklistRes = await checklistPatch(
      new Request("http://localhost/api/projects/proj-1/checklist", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          action: "update",
          itemId: "chk-1",
          completed: true,
        }),
      }),
      ctx
    );
    const checklistJson = await checklistRes.json();
    expect(checklistRes.status).toBe(200);
    expect(checklistJson.data.completion.percentage).toBe(100);

    mockRepo.getAuthorizedProject.mockResolvedValue(sampleProject);
    mockRepo.addAuthorizedAnalysisVersion.mockResolvedValue({
      ...sampleProject,
      latestAnalysis: { ...sampleProject.latestAnalysis, version: 2 },
    });
    const reanalyzeRes = await reanalyzePost(
      new Request("http://localhost/api/projects/proj-1/reanalyze", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          originalRequest:
            "Build a website with product pages and launch by June 1, 2026.",
        }),
      }),
      ctx
    );
    expect(reanalyzeRes.status).toBe(201);

    mockRepo.getAuthorizedProject.mockResolvedValue(sampleProject);
    const exportRes = await exportGet(
      new Request("http://localhost/api/projects/proj-1/export?format=md", {
        headers: { cookie },
      }),
      ctx
    );
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("content-type")).toContain("text/markdown");
    const md = await exportRes.text();
    expect(md).toContain("# BriefReady Export: My Project");
    expect(md).toContain("Product pages");

    const txtRes = await exportGet(
      new Request("http://localhost/api/projects/proj-1/export?format=txt", {
        headers: { cookie },
      }),
      ctx
    );
    expect(txtRes.status).toBe(200);
    expect(txtRes.headers.get("content-type")).toContain("text/plain");
    expect(txtRes.headers.get("content-disposition")).toContain(
      'filename="my-project.txt"'
    );
    const txt = await txtRes.text();
    expect(txt).toContain("BRIEFREADY PROJECT REPORT — MY PROJECT");
    expect(txt).toContain("**PRODUCT PAGES**");
  });
});
