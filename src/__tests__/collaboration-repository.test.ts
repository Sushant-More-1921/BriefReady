import { describe, expect, it } from "vitest";
import {
  DuplicateSubmissionError,
  ShareTokenExpiredError,
  ShareTokenRevokedError,
} from "@/lib/collaboration/errors";
import {
  createOrRotateSharedBrief,
  getCollaborationSummaryForOwner,
  getSharedBriefForClient,
  revokeSharedBrief,
  submitClientResponse,
  submitRequirementApproval,
} from "@/lib/collaboration/repository";

function createStatefulDb() {
  const project = {
    id: "proj-1",
    userId: "owner-1",
    name: "Acme Website",
    originalRequest: "Build a website with product pages.",
    checklistItems: [
      {
        id: "chk-1",
        title: "Product pages",
        description: "Build product pages",
        completed: false,
      },
    ],
  };
  const analysis = {
    id: "ana-1",
    projectId: "proj-1",
    version: 1,
    projectOverview: "Build a website.",
    findings: [
      {
        id: "finding-1",
        title: "Product pages",
        category: "deliverable",
        status: "confirmed",
        description: "Product pages requested.",
        evidence: { quote: "product pages" },
        priority: "high",
        verification: {
          status: "verified",
          verified: true,
          originalStatus: "confirmed",
          reason: "Exact match",
          matchType: "exact",
          matchedRange: { start: 20, end: 33 },
        },
      },
    ],
    questions: [
      {
        id: "q-1",
        question: "How many product pages are needed?",
        priority: "high",
        relatedFindingId: "finding-1",
        relatedRequirement: "Product pages",
        reason: "Scope sizing",
      },
    ],
    brief: {
      projectName: "Acme Website",
      projectOverview: "Build a website.",
      objectives: ["To be confirmed"],
      confirmedScope: ["Product pages"],
      deliverables: ["Product pages"],
      technicalRequirements: ["To be confirmed"],
      timeline: "To be confirmed",
      budget: "To be confirmed",
      responsibilities: ["To be confirmed"],
      dependencies: ["To be confirmed"],
      acceptanceCriteria: ["To be confirmed"],
      unresolvedDecisions: ["How many product pages?"],
      disclaimer: "Review before finalizing.",
    },
  };

  const sharedBriefs: Array<Record<string, unknown>> = [];
  const clientResponses: Array<Record<string, unknown>> = [];
  const requirementApprovals: Array<Record<string, unknown>> = [];
  const decisionRecords: Array<Record<string, unknown>> = [];
  let seq = 1;

  const tx = {
    sharedBrief: {
      updateMany: async ({
        where,
        data,
      }: {
        where: { projectId: string; isActive?: boolean; id?: string };
        data: Record<string, unknown>;
      }) => {
        let count = 0;
        for (const row of sharedBriefs) {
          if (
            row.projectId === where.projectId &&
            (where.isActive === undefined || row.isActive === where.isActive) &&
            (where.id === undefined || row.id === where.id)
          ) {
            Object.assign(row, data);
            count += 1;
          }
        }
        return { count };
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          ...data,
          id: `share-${seq++}`,
          revokedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          analysis: { version: analysis.version },
        };
        sharedBriefs.push(row);
        return row;
      },
    },
    requirementApproval: {
      findUnique: async ({
        where,
      }: {
        where: {
          analysisId_requirementId: {
            analysisId: string;
            requirementId: string;
          };
        };
      }) =>
        requirementApprovals.find(
          (r) =>
            r.analysisId === where.analysisId_requirementId.analysisId &&
            r.requirementId === where.analysisId_requirementId.requirementId
        ) ?? null,
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: {
          analysisId_requirementId: {
            analysisId: string;
            requirementId: string;
          };
        };
        update: Record<string, unknown>;
        create: Record<string, unknown>;
      }) => {
        const existing = requirementApprovals.find(
          (r) =>
            r.analysisId === where.analysisId_requirementId.analysisId &&
            r.requirementId === where.analysisId_requirementId.requirementId
        );
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const created = {
          ...create,
          id: `app-${seq++}`,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        requirementApprovals.push(created);
        return created;
      },
    },
    decisionRecord: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          ...data,
          id: `dec-${seq++}`,
          createdAt: new Date(),
        };
        decisionRecords.push(row);
        return row;
      },
    },
  };

  return {
    project: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === project.id ? project : null,
    },
    analysis: {
      findFirst: async ({
        where,
        include,
      }: {
        where: { projectId: string; id?: string };
        include?: { clientResponses?: unknown; requirementApprovals?: unknown };
      }) => {
        if (
          where.projectId === project.id &&
          (!where.id || where.id === analysis.id)
        ) {
          return {
            ...analysis,
            ...(include?.clientResponses
              ? { clientResponses: [...clientResponses] }
              : {}),
            ...(include?.requirementApprovals
              ? { requirementApprovals: [...requirementApprovals] }
              : {}),
          };
        }
        return null;
      },
    },
    sharedBrief: {
      ...tx.sharedBrief,
      findUnique: async ({ where }: { where: { tokenHash: string } }) => {
        const found = sharedBriefs.find(
          (s) => s.tokenHash === where.tokenHash
        );
        return found ? { ...found, project, analysis } : null;
      },
      findFirst: async ({
        where,
      }: {
        where: { id: string; projectId: string };
      }) =>
        sharedBriefs.find(
          (s) => s.id === where.id && s.projectId === where.projectId
        ) ?? null,
      findMany: async () =>
        sharedBriefs.map((s) => ({ ...s, analysis: { version: 1 } })),
    },
    clientResponse: {
      findMany: async () => [...clientResponses],
      findUnique: async ({
        where,
      }: {
        where: {
          analysisId_questionId: { analysisId: string; questionId: string };
        };
      }) =>
        clientResponses.find(
          (r) =>
            r.analysisId === where.analysisId_questionId.analysisId &&
            r.questionId === where.analysisId_questionId.questionId
        ) ?? null,
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: {
          analysisId_questionId: { analysisId: string; questionId: string };
        };
        update: Record<string, unknown>;
        create: Record<string, unknown>;
      }) => {
        const existing = clientResponses.find(
          (r) =>
            r.analysisId === where.analysisId_questionId.analysisId &&
            r.questionId === where.analysisId_questionId.questionId
        );
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const row = {
          ...create,
          id: `resp-${seq++}`,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        clientResponses.push(row);
        return row;
      },
    },
    requirementApproval: {
      ...tx.requirementApproval,
      findMany: async () => [...requirementApprovals],
    },
    decisionRecord: {
      ...tx.decisionRecord,
      findMany: async () => [...decisionRecords].reverse(),
    },
    $transaction: async (fn: (arg: typeof tx) => Promise<unknown>) => fn(tx),
    _sharedBriefs: sharedBriefs,
  };
}

describe("Collaboration Repository End-to-End Logic", () => {
  it("executes full workflow, enforces pending default, preserves decision history, and blocks revoked/expired tokens", async () => {
    const db = createStatefulDb() as unknown as Parameters<
      typeof createOrRotateSharedBrief
    >[1] & { _sharedBriefs: Array<Record<string, unknown>> };

    const share = await createOrRotateSharedBrief(
      { projectId: "proj-1", userId: "owner-1", expiresInDays: 7 },
      db
    );
    expect(share.status).toBe("Active");
    const rawToken = share.sharePath!.replace("/share/", "");

    // Client opens link: requirements start strictly Pending, no owner userId leaked
    const clientView = await getSharedBriefForClient(rawToken, db);
    expect(clientView.projectName).toBe("Acme Website");
    expect((clientView as unknown as Record<string, unknown>).userId).toBeUndefined();
    expect(clientView.requirements[0].approvalStatus).toBe("Pending");
    expect(clientView.questions[0].status).toBe("Pending");

    // Client answers question
    await submitClientResponse(
      {
        token: rawToken,
        questionId: "q-1",
        responseText: "12 product pages",
        responderName: "Client Lead",
      },
      db
    );

    // Duplicate response rejected
    await expect(
      submitClientResponse(
        {
          token: rawToken,
          questionId: "q-1",
          responseText: "12 product pages",
        },
        db
      )
    ).rejects.toThrow(DuplicateSubmissionError);

    // Client approves then rejects -> preserves 2 historical DecisionRecord entries
    await submitRequirementApproval(
      {
        token: rawToken,
        requirementId: "finding-1",
        decision: "Approved",
        decisionMaker: "Client Lead",
      },
      db
    );
    await expect(
      submitRequirementApproval(
        {
          token: rawToken,
          requirementId: "finding-1",
          decision: "Approved",
          decisionMaker: "Client Lead",
        },
        db
      )
    ).rejects.toThrow(DuplicateSubmissionError);

    await submitRequirementApproval(
      {
        token: rawToken,
        requirementId: "finding-1",
        decision: "Rejected",
        comment: "Defer to phase 2",
        decisionMaker: "Client Lead",
      },
      db
    );

    // Owner checks collaboration summary & full decision history
    const summary = await getCollaborationSummaryForOwner(
      { projectId: "proj-1", userId: "owner-1" },
      db
    );
    expect(summary.metrics.rejectedRequirements).toBe(1);
    expect(summary.metrics.answeredQuestions).toBe(1);
    expect(summary.decisionRecords).toHaveLength(2);
    expect(summary.decisionRecords[0].previousStatus).toBe("Approved");
    expect(summary.decisionRecords[0].newStatus).toBe("Rejected");
    expect(summary.decisionRecords[1].previousStatus).toBe("Pending");
    expect(summary.decisionRecords[1].newStatus).toBe("Approved");

    // Revoke link -> client immediately blocked
    await revokeSharedBrief(
      { projectId: "proj-1", userId: "owner-1", shareId: share.id },
      db
    );
    await expect(getSharedBriefForClient(rawToken, db)).rejects.toThrow(
      ShareTokenRevokedError
    );

    // Expired link check
    const share2 = await createOrRotateSharedBrief(
      { projectId: "proj-1", userId: "owner-1", expiresInDays: 1 },
      db
    );
    const rawToken2 = share2.sharePath!.replace("/share/", "");
    db._sharedBriefs[1].expiresAt = new Date(Date.now() - 1000);
    await expect(getSharedBriefForClient(rawToken2, db)).rejects.toThrow(
      ShareTokenExpiredError
    );
  });
});
