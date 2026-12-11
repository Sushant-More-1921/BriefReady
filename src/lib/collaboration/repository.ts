import type { PrismaClient } from "@/generated/prisma/client";
import {
  getDb,
  ProjectForbiddenError,
  ProjectNotFoundError,
  withDbRetry,
} from "@/lib/db";
import type {
  ClarificationQuestion,
  ProjectBrief,
  VerifiedFinding,
} from "@/types/analysis";
import type {
  ApprovalStatus,
  ClientResponseDTO,
  CollaborationActivityItem,
  CollaborationMetrics,
  CollaborationQuestionItem,
  CollaborationRequirementItem,
  CollaborationSummaryDTO,
  DecisionRecordDTO,
  RequirementApprovalDTO,
  SharedBriefClientViewDTO,
  SharedBriefDTO,
  ShareLinkStatus,
} from "@/types/collaboration";
import {
  CollaborationTargetNotFoundError,
  DuplicateSubmissionError,
  ShareTokenExpiredError,
  ShareTokenInvalidError,
  ShareTokenRevokedError,
} from "./errors";
import {
  decryptShareToken,
  encryptShareToken,
  generateRawShareToken,
  hashShareToken,
  isValidShareTokenFormat,
} from "./tokens";

function computeShareStatus(record: {
  isActive: boolean;
  revokedAt: Date | null;
  expiresAt: Date | null;
}): Exclude<ShareLinkStatus, "NotShared"> {
  if (!record.isActive || record.revokedAt !== null) {
    return "Revoked";
  }
  if (record.expiresAt && record.expiresAt <= new Date()) {
    return "Expired";
  }
  return "Active";
}

function mapSharedBrief(
  record: {
    id: string;
    projectId: string;
    analysisId: string;
    encryptedToken: string;
    isActive: boolean;
    expiresAt: Date | null;
    revokedAt: Date | null;
    createdAt: Date;
    analysis?: { version: number } | null;
  },
  includeSharePath: boolean
): SharedBriefDTO {
  const status = computeShareStatus(record);
  const rawToken =
    includeSharePath && status === "Active"
      ? decryptShareToken(record.encryptedToken)
      : null;

  return {
    id: record.id,
    projectId: record.projectId,
    analysisId: record.analysisId,
    analysisVersion: record.analysis?.version ?? 1,
    status,
    isActive: status === "Active",
    expiresAt: record.expiresAt ? record.expiresAt.toISOString() : null,
    revokedAt: record.revokedAt ? record.revokedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    sharePath: rawToken ? `/share/${rawToken}` : null,
  };
}

function mapClientResponse(record: {
  id: string;
  projectId: string;
  analysisId: string;
  sharedBriefId: string;
  questionId: string;
  questionText: string;
  relatedRequirement: string;
  status: string;
  responseText: string;
  responderName: string;
  createdAt: Date;
  updatedAt: Date;
}): ClientResponseDTO {
  return {
    id: record.id,
    projectId: record.projectId,
    analysisId: record.analysisId,
    sharedBriefId: record.sharedBriefId,
    questionId: record.questionId,
    questionText: record.questionText,
    relatedRequirement: record.relatedRequirement,
    status: record.status === "Answered" ? "Answered" : "Pending",
    responseText: record.responseText,
    responderName: record.responderName,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function mapRequirementApproval(record: {
  id: string;
  projectId: string;
  analysisId: string;
  sharedBriefId: string;
  requirementId: string;
  requirementTitle: string;
  status: string;
  comment: string | null;
  decisionMaker: string;
  decidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): RequirementApprovalDTO {
  const status: ApprovalStatus =
    record.status === "Approved" || record.status === "Rejected"
      ? record.status
      : "Pending";

  return {
    id: record.id,
    projectId: record.projectId,
    analysisId: record.analysisId,
    sharedBriefId: record.sharedBriefId,
    requirementId: record.requirementId,
    requirementTitle: record.requirementTitle,
    status,
    comment: record.comment,
    decisionMaker: record.decisionMaker,
    decidedAt: record.decidedAt ? record.decidedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function mapDecisionRecord(record: {
  id: string;
  projectId: string;
  analysisId: string;
  sharedBriefId: string;
  requirementId: string;
  requirementTitle: string;
  previousStatus: string;
  newStatus: string;
  decisionStatus: string;
  comment: string | null;
  decisionMaker: string;
  createdAt: Date;
}): DecisionRecordDTO {
  const normalize = (val: string): ApprovalStatus =>
    val === "Approved" || val === "Rejected" ? val : "Pending";

  return {
    id: record.id,
    projectId: record.projectId,
    analysisId: record.analysisId,
    sharedBriefId: record.sharedBriefId,
    requirementId: record.requirementId,
    requirementTitle: record.requirementTitle,
    previousStatus: normalize(record.previousStatus),
    newStatus: normalize(record.newStatus),
    decisionStatus: normalize(record.decisionStatus),
    comment: record.comment,
    decisionMaker: record.decisionMaker,
    createdAt: record.createdAt.toISOString(),
  };
}

function buildRequirementsWithApprovals(
  findings: VerifiedFinding[],
  approvals: RequirementApprovalDTO[]
): CollaborationRequirementItem[] {
  const approvalMap = new Map(approvals.map((a) => [a.requirementId, a]));

  return findings.map((f) => {
    const approval = approvalMap.get(f.id);
    return {
      id: f.id,
      title: f.title,
      category: f.category,
      findingStatus: f.status,
      description: f.description,
      clarificationNote: f.clarificationNote ?? null,
      importanceReason: f.importanceReason ?? null,
      evidence: f.evidence,
      priority: f.priority,
      approvalStatus: approval?.status ?? "Pending",
      comment: approval?.comment ?? null,
      decisionMaker: approval?.decisionMaker ?? null,
      decidedAt: approval?.decidedAt ?? null,
    };
  });
}

function buildQuestionsWithResponses(
  questions: ClarificationQuestion[],
  responses: ClientResponseDTO[]
): CollaborationQuestionItem[] {
  const responseMap = new Map(responses.map((r) => [r.questionId, r]));

  return questions.map((q) => {
    const resp = responseMap.get(q.id);
    return {
      id: q.id,
      question: q.question,
      priority: q.priority,
      relatedFindingId: q.relatedFindingId,
      relatedRequirement: q.relatedRequirement,
      reason: q.reason,
      status: resp?.status ?? "Pending",
      responseText: resp?.responseText ?? null,
      responderName: resp?.responderName ?? null,
      answeredAt: resp?.updatedAt ?? null,
    };
  });
}

async function assertProjectOwnership(
  projectId: string,
  userId: string,
  db: PrismaClient
) {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true, userId: true, name: true },
  });
  if (!project) {
    throw new ProjectNotFoundError();
  }
  if (project.userId !== userId) {
    throw new ProjectForbiddenError();
  }
  return project;
}

async function validateActiveShareToken(rawToken: string, db: PrismaClient) {
  if (!isValidShareTokenFormat(rawToken)) {
    throw new ShareTokenInvalidError();
  }

  const tokenHash = hashShareToken(rawToken);
  const record = await db.sharedBrief.findUnique({
    where: { tokenHash },
    include: {
      project: {
        select: {
          id: true,
          name: true,
          checklistItems: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              title: true,
              description: true,
              completed: true,
            },
          },
        },
      },
      analysis: true,
    },
  });

  if (!record) {
    throw new ShareTokenInvalidError();
  }

  if (!record.isActive || record.revokedAt !== null) {
    throw new ShareTokenRevokedError();
  }

  if (record.expiresAt && record.expiresAt <= new Date()) {
    throw new ShareTokenExpiredError();
  }

  return record;
}

export async function createOrRotateSharedBrief(
  params: {
    projectId: string;
    userId: string;
    analysisId?: string;
    expiresInDays?: number | null;
  },
  db: PrismaClient = getDb()
): Promise<SharedBriefDTO> {
  await assertProjectOwnership(params.projectId, params.userId, db);

  const analysis = params.analysisId
    ? await db.analysis.findFirst({
        where: { id: params.analysisId, projectId: params.projectId },
        select: { id: true, version: true },
      })
    : await db.analysis.findFirst({
        where: { projectId: params.projectId },
        orderBy: { version: "desc" },
        select: { id: true, version: true },
      });

  if (!analysis) {
    throw new ProjectNotFoundError(
      "No analysis exists for this project yet. Run an analysis before sharing the brief."
    );
  }

  const rawToken = generateRawShareToken();
  const tokenHash = hashShareToken(rawToken);
  const encryptedToken = encryptShareToken(rawToken);
  const now = new Date();
  const expiresAt =
    typeof params.expiresInDays === "number" && params.expiresInDays > 0
      ? new Date(now.getTime() + params.expiresInDays * 86_400_000)
      : null;

  const created = await db.$transaction(async (tx) => {
    await tx.sharedBrief.updateMany({
      where: {
        projectId: params.projectId,
        isActive: true,
      },
      data: {
        isActive: false,
        revokedAt: now,
      },
    });

    return tx.sharedBrief.create({
      data: {
        projectId: params.projectId,
        analysisId: analysis.id,
        tokenHash,
        encryptedToken,
        isActive: true,
        expiresAt,
        createdByUserId: params.userId,
      },
      include: {
        analysis: { select: { version: true } },
      },
    });
  });

  return mapSharedBrief(created, true);
}

export async function revokeSharedBrief(
  params: {
    projectId: string;
    userId: string;
    shareId?: string;
  },
  db: PrismaClient = getDb()
): Promise<{ revokedCount: number }> {
  await assertProjectOwnership(params.projectId, params.userId, db);

  const now = new Date();
  if (params.shareId) {
    const existing = await db.sharedBrief.findFirst({
      where: { id: params.shareId, projectId: params.projectId },
      select: { id: true, isActive: true },
    });
    if (!existing) {
      throw new ProjectNotFoundError("Shared brief link not found.");
    }
    const result = await db.sharedBrief.updateMany({
      where: { id: params.shareId, projectId: params.projectId, isActive: true },
      data: { isActive: false, revokedAt: now },
    });
    return { revokedCount: result.count };
  }

  const result = await db.sharedBrief.updateMany({
    where: { projectId: params.projectId, isActive: true },
    data: { isActive: false, revokedAt: now },
  });
  return { revokedCount: result.count };
}

export async function getCollaborationSummaryForOwner(
  params: {
    projectId: string;
    userId: string;
    analysisId?: string;
  },
  db?: PrismaClient
): Promise<CollaborationSummaryDTO> {
  const runRead = async () => {
    const client = db ?? getDb();
    return Promise.all([
      client.project.findUnique({
        where: { id: params.projectId },
        select: { id: true, userId: true, name: true },
      }),
      params.analysisId
        ? client.analysis.findFirst({
            where: { id: params.analysisId, projectId: params.projectId },
            include: {
              clientResponses: { orderBy: { updatedAt: "desc" } },
              requirementApprovals: { orderBy: { updatedAt: "desc" } },
            },
          })
        : client.analysis.findFirst({
            where: { projectId: params.projectId },
            orderBy: { version: "desc" },
            include: {
              clientResponses: { orderBy: { updatedAt: "desc" } },
              requirementApprovals: { orderBy: { updatedAt: "desc" } },
            },
          }),
      client.sharedBrief.findMany({
        where: { projectId: params.projectId },
        orderBy: { createdAt: "desc" },
        include: { analysis: { select: { version: true } } },
      }),
      client.decisionRecord.findMany({
        where: { projectId: params.projectId },
        orderBy: { createdAt: "desc" },
      }),
    ]);
  };
  const [project, targetAnalysis, shareRows, decisionRows] = db
    ? await runRead()
    : await withDbRetry(runRead);

  if (!project) throw new ProjectNotFoundError();
  if (project.userId !== params.userId) throw new ProjectForbiddenError();

  const responseRows = targetAnalysis?.clientResponses ?? [];
  const approvalRows = targetAnalysis?.requirementApprovals ?? [];

  const shares = shareRows.map((s) => mapSharedBrief(s, true));
  const activeShare = shares.find((s) => s.status === "Active") ?? null;
  const latestShare = shares[0] ?? null;
  const shareStatus: ShareLinkStatus = activeShare
    ? "Active"
    : latestShare
      ? latestShare.status
      : "NotShared";

  const findings =
    (targetAnalysis?.findings as unknown as VerifiedFinding[] | undefined) ??
    [];
  const rawQuestions =
    (targetAnalysis?.questions as unknown as
      | ClarificationQuestion[]
      | undefined) ?? [];

  const clientResponses = responseRows.map(mapClientResponse);
  const approvals = approvalRows.map(mapRequirementApproval);
  const decisionRecords = decisionRows.map(mapDecisionRecord);

  const requirements = buildRequirementsWithApprovals(findings, approvals);
  const questions = buildQuestionsWithResponses(rawQuestions, clientResponses);

  const approvedRequirements = requirements.filter(
    (r) => r.approvalStatus === "Approved"
  ).length;
  const rejectedRequirements = requirements.filter(
    (r) => r.approvalStatus === "Rejected"
  ).length;
  const pendingApprovals =
    requirements.length - approvedRequirements - rejectedRequirements;

  const answeredQuestions = questions.filter(
    (q) => q.status === "Answered"
  ).length;
  const pendingQuestions = questions.length - answeredQuestions;

  const metrics: CollaborationMetrics = {
    totalRequirements: requirements.length,
    pendingApprovals,
    approvedRequirements,
    rejectedRequirements,
    totalQuestions: questions.length,
    answeredQuestions,
    pendingQuestions,
  };

  const recentActivity: CollaborationActivityItem[] = [
    ...clientResponses.map((r) => ({
      id: `resp-${r.id}`,
      type: "response" as const,
      actor: r.responderName,
      summary: `Answered: "${r.questionText}"`,
      detail: r.responseText,
      createdAt: r.updatedAt,
    })),
    ...decisionRecords.map((d) => ({
      id: `dec-${d.id}`,
      type: "decision" as const,
      actor: d.decisionMaker,
      summary: `${d.newStatus} "${d.requirementTitle}" (${d.previousStatus} → ${d.newStatus})`,
      detail: d.comment,
      createdAt: d.createdAt,
    })),
  ]
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
    .slice(0, 20);

  return {
    projectId: project.id,
    projectName: project.name,
    analysisId: targetAnalysis?.id ?? null,
    analysisVersion: targetAnalysis?.version ?? null,
    shareStatus,
    activeShare,
    shareHistory: shares,
    metrics,
    requirements,
    questions,
    clientResponses,
    approvals,
    decisionRecords,
    recentActivity,
  };
}

export async function getDecisionHistoryForOwner(
  params: { projectId: string; userId: string },
  db: PrismaClient = getDb()
): Promise<{
  decisionRecords: DecisionRecordDTO[];
  clientResponses: ClientResponseDTO[];
  approvals: RequirementApprovalDTO[];
}> {
  const [project, decisions, responses, approvals] = await Promise.all([
    db.project.findUnique({
      where: { id: params.projectId },
      select: { id: true, userId: true },
    }),
    db.decisionRecord.findMany({
      where: { projectId: params.projectId },
      orderBy: { createdAt: "desc" },
    }),
    db.clientResponse.findMany({
      where: { projectId: params.projectId },
      orderBy: { updatedAt: "desc" },
    }),
    db.requirementApproval.findMany({
      where: { projectId: params.projectId },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  if (!project) throw new ProjectNotFoundError();
  if (project.userId !== params.userId) throw new ProjectForbiddenError();

  return {
    decisionRecords: decisions.map(mapDecisionRecord),
    clientResponses: responses.map(mapClientResponse),
    approvals: approvals.map(mapRequirementApproval),
  };
}

export async function getSharedBriefForClient(
  rawToken: string,
  db: PrismaClient = getDb()
): Promise<SharedBriefClientViewDTO> {
  const share = await validateActiveShareToken(rawToken, db);

  const [responseRows, approvalRows, decisionRows] = await Promise.all([
    db.clientResponse.findMany({
      where: { analysisId: share.analysisId },
      orderBy: { updatedAt: "desc" },
    }),
    db.requirementApproval.findMany({
      where: { analysisId: share.analysisId },
      orderBy: { updatedAt: "desc" },
    }),
    db.decisionRecord.findMany({
      where: { analysisId: share.analysisId },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const findings =
    (share.analysis.findings as unknown as VerifiedFinding[] | undefined) ?? [];
  const rawQuestions =
    (share.analysis.questions as unknown as
      | ClarificationQuestion[]
      | undefined) ?? [];

  const responses = responseRows.map(mapClientResponse);
  const approvals = approvalRows.map(mapRequirementApproval);

  return {
    shareId: share.id,
    projectName: share.project.name,
    analysisVersion: share.analysis.version,
    expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
    createdAt: share.createdAt.toISOString(),
    brief: share.analysis.brief as unknown as ProjectBrief,
    requirements: buildRequirementsWithApprovals(findings, approvals),
    questions: buildQuestionsWithResponses(rawQuestions, responses),
    deliverables: share.project.checklistItems.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      completed: item.completed,
    })),
    decisionHistory: decisionRows.map(mapDecisionRecord),
  };
}

export async function submitClientResponse(
  params: {
    token: string;
    questionId: string;
    responseText: string;
    responderName?: string;
  },
  db: PrismaClient = getDb()
): Promise<ClientResponseDTO> {
  const share = await validateActiveShareToken(params.token, db);
  const questions =
    (share.analysis.questions as unknown as
      | ClarificationQuestion[]
      | undefined) ?? [];

  const targetQuestion = questions.find((q) => q.id === params.questionId);
  if (!targetQuestion) {
    throw new CollaborationTargetNotFoundError(
      "Clarification question was not found in this shared brief."
    );
  }

  const actor = params.responderName?.trim() || "Client";
  const existing = await db.clientResponse.findUnique({
    where: {
      analysisId_questionId: {
        analysisId: share.analysisId,
        questionId: params.questionId,
      },
    },
  });

  if (existing && existing.responseText === params.responseText) {
    throw new DuplicateSubmissionError(
      "This clarification response has already been submitted."
    );
  }

  const saved = await db.clientResponse.upsert({
    where: {
      analysisId_questionId: {
        analysisId: share.analysisId,
        questionId: params.questionId,
      },
    },
    update: {
      sharedBriefId: share.id,
      status: "Answered",
      responseText: params.responseText,
      responderName: actor,
    },
    create: {
      projectId: share.projectId,
      analysisId: share.analysisId,
      sharedBriefId: share.id,
      questionId: targetQuestion.id,
      questionText: targetQuestion.question,
      relatedRequirement: targetQuestion.relatedRequirement || "",
      status: "Answered",
      responseText: params.responseText,
      responderName: actor,
    },
  });

  return mapClientResponse(saved);
}

export async function submitRequirementApproval(
  params: {
    token: string;
    requirementId: string;
    decision: "Approved" | "Rejected";
    comment?: string | null;
    decisionMaker?: string;
  },
  db: PrismaClient = getDb()
): Promise<{
  approval: RequirementApprovalDTO;
  decisionRecord: DecisionRecordDTO;
}> {
  const share = await validateActiveShareToken(params.token, db);
  const findings =
    (share.analysis.findings as unknown as VerifiedFinding[] | undefined) ?? [];

  const targetFinding = findings.find((f) => f.id === params.requirementId);
  if (!targetFinding) {
    throw new CollaborationTargetNotFoundError(
      "Requirement was not found in this shared brief."
    );
  }

  const normalizedComment = params.comment?.trim() ? params.comment.trim() : null;
  const actor = params.decisionMaker?.trim() || "Client";
  const now = new Date();

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.requirementApproval.findUnique({
      where: {
        analysisId_requirementId: {
          analysisId: share.analysisId,
          requirementId: params.requirementId,
        },
      },
    });

    const previousStatus: ApprovalStatus =
      existing &&
      (existing.status === "Approved" || existing.status === "Rejected")
        ? existing.status
        : "Pending";

    if (
      existing &&
      existing.status === params.decision &&
      (existing.comment ?? null) === normalizedComment
    ) {
      throw new DuplicateSubmissionError(
        `This requirement is already marked as ${params.decision}.`
      );
    }

    const approval = await tx.requirementApproval.upsert({
      where: {
        analysisId_requirementId: {
          analysisId: share.analysisId,
          requirementId: params.requirementId,
        },
      },
      update: {
        sharedBriefId: share.id,
        status: params.decision,
        comment: normalizedComment,
        decisionMaker: actor,
        decidedAt: now,
      },
      create: {
        projectId: share.projectId,
        analysisId: share.analysisId,
        sharedBriefId: share.id,
        requirementId: targetFinding.id,
        requirementTitle: targetFinding.title,
        status: params.decision,
        comment: normalizedComment,
        decisionMaker: actor,
        decidedAt: now,
      },
    });

    const decisionRecord = await tx.decisionRecord.create({
      data: {
        projectId: share.projectId,
        analysisId: share.analysisId,
        sharedBriefId: share.id,
        requirementId: targetFinding.id,
        requirementTitle: targetFinding.title,
        previousStatus,
        newStatus: params.decision,
        decisionStatus: params.decision,
        comment: normalizedComment,
        decisionMaker: actor,
      },
    });

    return { approval, decisionRecord };
  });

  return {
    approval: mapRequirementApproval(result.approval),
    decisionRecord: mapDecisionRecord(result.decisionRecord),
  };
}
