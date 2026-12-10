import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DuplicateSubmissionError,
  ShareTokenExpiredError,
  ShareTokenInvalidError,
  ShareTokenRevokedError,
} from "@/lib/collaboration/errors";
import {
  decryptShareToken,
  encryptShareToken,
  generateRawShareToken,
  hashShareToken,
  isValidShareTokenFormat,
} from "@/lib/collaboration/tokens";
import { resetRateLimitsForTest } from "@/lib/security/rate-limit";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/security/session";

const { mockCollabRepo } = vi.hoisted(() => ({
  mockCollabRepo: {
    createOrRotateSharedBrief: vi.fn(),
    revokeSharedBrief: vi.fn(),
    getCollaborationSummaryForOwner: vi.fn(),
    getDecisionHistoryForOwner: vi.fn(),
    getSharedBriefForClient: vi.fn(),
    submitClientResponse: vi.fn(),
    submitRequirementApproval: vi.fn(),
  },
}));

vi.mock("@/lib/collaboration/repository", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/collaboration/repository")>();
  return {
    ...actual,
    createOrRotateSharedBrief: (...args: unknown[]) =>
      mockCollabRepo.createOrRotateSharedBrief(...args),
    revokeSharedBrief: (...args: unknown[]) =>
      mockCollabRepo.revokeSharedBrief(...args),
    getCollaborationSummaryForOwner: (...args: unknown[]) =>
      mockCollabRepo.getCollaborationSummaryForOwner(...args),
    getDecisionHistoryForOwner: (...args: unknown[]) =>
      mockCollabRepo.getDecisionHistoryForOwner(...args),
    getSharedBriefForClient: (...args: unknown[]) =>
      mockCollabRepo.getSharedBriefForClient(...args),
    submitClientResponse: (...args: unknown[]) =>
      mockCollabRepo.submitClientResponse(...args),
    submitRequirementApproval: (...args: unknown[]) =>
      mockCollabRepo.submitRequirementApproval(...args),
  };
});

import { POST as approvalPost } from "@/app/api/approvals/route";
import { POST as clientResponsePost } from "@/app/api/client-response/route";
import { GET as decisionsGet } from "@/app/api/decisions/route";
import { GET as shareClientGet } from "@/app/api/share/[token]/route";
import {
  DELETE as shareDelete,
  GET as shareOwnerGet,
  PATCH as sharePatch,
  POST as sharePost,
} from "@/app/api/share/route";

function makeSessionCookie(userId = "owner-1", email = "owner@example.com") {
  const token = createSessionToken({
    userId,
    email,
    issuedAt: Date.now(),
  });
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`;
}

describe("Collaboration Token Security", () => {
  it("generates cryptographically valid tokens, hashes, and encrypts/decrypts", () => {
    const raw = generateRawShareToken();
    expect(isValidShareTokenFormat(raw)).toBe(true);
    expect(isValidShareTokenFormat("short")).toBe(false);
    expect(isValidShareTokenFormat("bad token with spaces!")).toBe(false);

    const hashA = hashShareToken(raw);
    const hashB = hashShareToken(raw);
    expect(hashA).toBe(hashB);
    expect(hashA).toHaveLength(64);

    const encrypted = encryptShareToken(raw);
    expect(encrypted).not.toContain(raw);
    expect(decryptShareToken(encrypted)).toBe(raw);
    expect(decryptShareToken(`${encrypted}tamper`)).toBeNull();
  });
});

describe("Collaboration API Routes (Auth, Validation, Client Flow)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitsForTest();
  });

  it("blocks unauthenticated owner requests to /api/share and /api/decisions", async () => {
    const getRes = await shareOwnerGet(
      new Request("http://localhost/api/share?projectId=proj-1")
    );
    expect(getRes.status).toBe(401);

    const postRes = await sharePost(
      new Request("http://localhost/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: "proj-1" }),
      })
    );
    expect(postRes.status).toBe(401);

    const decisionsRes = await decisionsGet(
      new Request("http://localhost/api/decisions?projectId=proj-1")
    );
    expect(decisionsRes.status).toBe(401);
  });

  it("allows owner to create, view summary, and revoke share links", async () => {
    const cookie = makeSessionCookie();

    mockCollabRepo.createOrRotateSharedBrief.mockResolvedValueOnce({
      id: "share-1",
      projectId: "proj-1",
      analysisId: "ana-1",
      analysisVersion: 1,
      status: "Active",
      isActive: true,
      expiresAt: null,
      revokedAt: null,
      createdAt: new Date().toISOString(),
      sharePath: "/share/securetoken12345678901234567890",
    });

    const createRes = await sharePost(
      new Request("http://localhost/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ projectId: "proj-1", expiresInDays: 14 }),
      })
    );
    expect(createRes.status).toBe(201);
    const createJson = await createRes.json();
    expect(createJson.data.share.sharePath).toContain("/share/");

    mockCollabRepo.getCollaborationSummaryForOwner.mockResolvedValueOnce({
      projectId: "proj-1",
      projectName: "Client Site",
      analysisId: "ana-1",
      analysisVersion: 1,
      shareStatus: "Active",
      activeShare: createJson.data.share,
      shareHistory: [createJson.data.share],
      metrics: {
        totalRequirements: 2,
        pendingApprovals: 1,
        approvedRequirements: 1,
        rejectedRequirements: 0,
        totalQuestions: 1,
        answeredQuestions: 1,
        pendingQuestions: 0,
      },
      requirements: [],
      questions: [],
      clientResponses: [],
      approvals: [],
      decisionRecords: [],
      recentActivity: [],
    });

    const summaryRes = await shareOwnerGet(
      new Request("http://localhost/api/share?projectId=proj-1", {
        headers: { cookie },
      })
    );
    expect(summaryRes.status).toBe(200);
    const summaryJson = await summaryRes.json();
    expect(summaryJson.data.summary.shareStatus).toBe("Active");

    mockCollabRepo.revokeSharedBrief.mockResolvedValue({ revokedCount: 1 });
    const revokeRes = await sharePatch(
      new Request("http://localhost/api/share", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ projectId: "proj-1", shareId: "share-1" }),
      })
    );
    expect(revokeRes.status).toBe(200);

    const deleteRes = await shareDelete(
      new Request("http://localhost/api/share?projectId=proj-1", {
        method: "DELETE",
        headers: { cookie },
      })
    );
    expect(deleteRes.status).toBe(200);
  });

  it("maps invalid, revoked, and expired share tokens cleanly on GET /api/share/[token]", async () => {
    mockCollabRepo.getSharedBriefForClient.mockRejectedValueOnce(
      new ShareTokenInvalidError()
    );
    const invalidRes = await shareClientGet(
      new Request("http://localhost/api/share/bad-token"),
      { params: Promise.resolve({ token: "bad-token" }) }
    );
    expect(invalidRes.status).toBe(404);

    mockCollabRepo.getSharedBriefForClient.mockRejectedValueOnce(
      new ShareTokenRevokedError()
    );
    const revokedRes = await shareClientGet(
      new Request("http://localhost/api/share/revoked-token"),
      { params: Promise.resolve({ token: "revoked-token" }) }
    );
    expect(revokedRes.status).toBe(410);

    mockCollabRepo.getSharedBriefForClient.mockRejectedValueOnce(
      new ShareTokenExpiredError()
    );
    const expiredRes = await shareClientGet(
      new Request("http://localhost/api/share/expired-token"),
      { params: Promise.resolve({ token: "expired-token" }) }
    );
    expect(expiredRes.status).toBe(410);
  });

  it("validates client responses, approvals, rejections, and duplicate submissions", async () => {
    const emptyResp = await clientResponsePost(
      new Request("http://localhost/api/client-response", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: "validtoken_12345678901234567890",
          questionId: "q-1",
          responseText: "   ",
        }),
      })
    );
    expect(emptyResp.status).toBe(400);

    mockCollabRepo.submitClientResponse.mockResolvedValueOnce({
      id: "resp-1",
      questionId: "q-1",
      status: "Answered",
      responseText: "Launch target is July 15.",
      responderName: "Alice",
    });
    const okResp = await clientResponsePost(
      new Request("http://localhost/api/client-response", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: "validtoken_12345678901234567890",
          questionId: "q-1",
          responseText: "Launch target is July 15.",
          responderName: "Alice",
        }),
      })
    );
    expect(okResp.status).toBe(201);

    mockCollabRepo.submitClientResponse.mockRejectedValueOnce(
      new DuplicateSubmissionError()
    );
    const dupResp = await clientResponsePost(
      new Request("http://localhost/api/client-response", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: "validtoken_12345678901234567890",
          questionId: "q-1",
          responseText: "Launch target is July 15.",
        }),
      })
    );
    expect(dupResp.status).toBe(409);

    const badDecision = await approvalPost(
      new Request("http://localhost/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: "validtoken_12345678901234567890",
          requirementId: "f-1",
          decision: "Maybe",
        }),
      })
    );
    expect(badDecision.status).toBe(400);

    mockCollabRepo.submitRequirementApproval.mockResolvedValueOnce({
      approval: {
        id: "app-1",
        requirementId: "f-1",
        status: "Rejected",
        comment: "Need fewer pages in phase 1.",
      },
      decisionRecord: {
        id: "dec-1",
        previousStatus: "Pending",
        newStatus: "Rejected",
      },
    });
    const rejectRes = await approvalPost(
      new Request("http://localhost/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: "validtoken_12345678901234567890",
          requirementId: "f-1",
          decision: "Rejected",
          comment: "Need fewer pages in phase 1.",
          decisionMaker: "Alice",
        }),
      })
    );
    expect(rejectRes.status).toBe(201);

    mockCollabRepo.getDecisionHistoryForOwner.mockResolvedValueOnce({
      decisionRecords: [
        {
          id: "dec-1",
          requirementId: "f-1",
          previousStatus: "Pending",
          newStatus: "Rejected",
        },
      ],
      clientResponses: [],
      approvals: [],
    });
    const histRes = await decisionsGet(
      new Request("http://localhost/api/decisions?projectId=proj-1", {
        headers: { cookie: makeSessionCookie() },
      })
    );
    expect(histRes.status).toBe(200);
    const histJson = await histRes.json();
    expect(histJson.data.decisionRecords).toHaveLength(1);
  });
});
