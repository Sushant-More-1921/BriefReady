import type { PrismaClient } from "@/generated/prisma/client";
import {
  getDb,
  ProjectForbiddenError,
  ProjectNotFoundError,
  withDbRetry,
} from "@/lib/db";
import { normalizeClientRequest } from "@/lib/validators/analysis.schema";
import type { VerifiedFinding } from "@/types/analysis";
import type {
  ConflictSeverity,
  ConflictStatus,
  DefinitionOfDoneDTO,
  DoDItemDTO,
  DoDItemStatus,
  IntelligenceSummaryDTO,
  LanguageAnalysisDTO,
  ProjectRiskDTO,
  RequirementConflictDTO,
  RiskLevel,
  RiskStatus,
} from "@/types/intelligence";
import {
  type GeneratedIntelligenceResult,
  generateProjectIntelligence,
} from "./engine";
import { detectClientRequestLanguage } from "./language";

function mapLanguageAnalysis(record: {
  id: string;
  projectId: string;
  analysisId: string | null;
  detectedLanguage: string;
  primaryLanguage: string;
  secondaryLanguage: string | null;
  isMixedLanguage: boolean;
  supported: boolean;
  confidence: string;
  analysisStatus: string;
  warningMessage: string | null;
  createdAt: Date;
}): LanguageAnalysisDTO {
  return {
    id: record.id,
    projectId: record.projectId,
    analysisId: record.analysisId,
    detectedLanguage: record.detectedLanguage,
    primaryLanguage:
      record.primaryLanguage === "English" ||
      record.primaryLanguage === "Hindi" ||
      record.primaryLanguage === "Marathi"
        ? record.primaryLanguage
        : "Unsupported",
    secondaryLanguage:
      record.secondaryLanguage === "English" ||
      record.secondaryLanguage === "Hindi" ||
      record.secondaryLanguage === "Marathi"
        ? record.secondaryLanguage
        : null,
    isMixedLanguage: record.isMixedLanguage,
    supported: record.supported,
    confidence:
      record.confidence === "high" || record.confidence === "low"
        ? record.confidence
        : "medium",
    analysisStatus: record.analysisStatus,
    warningMessage: record.warningMessage,
    createdAt: record.createdAt.toISOString(),
  };
}

function mapConflict(record: {
  id: string;
  projectId: string;
  analysisId: string | null;
  requirementAId: string;
  requirementATitle: string;
  requirementAQuote: string | null;
  requirementBId: string;
  requirementBTitle: string;
  requirementBQuote: string | null;
  explanation: string;
  severity: string;
  clarificationQuestion: string;
  status: string;
  resolutionNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}): RequirementConflictDTO {
  return {
    id: record.id,
    projectId: record.projectId,
    analysisId: record.analysisId,
    requirementAId: record.requirementAId,
    requirementATitle: record.requirementATitle,
    requirementAQuote: record.requirementAQuote,
    requirementBId: record.requirementBId,
    requirementBTitle: record.requirementBTitle,
    requirementBQuote: record.requirementBQuote,
    explanation: record.explanation,
    severity: (record.severity as ConflictSeverity) || "Medium",
    clarificationQuestion: record.clarificationQuestion,
    status: (record.status as ConflictStatus) || "Detected",
    resolutionNote: record.resolutionNote,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function mapRisk(record: {
  id: string;
  projectId: string;
  analysisId: string | null;
  title: string;
  description: string;
  relatedFindingId: string | null;
  relatedRequirement: string;
  evidenceOrReason: string;
  riskLevel: string;
  mitigation: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}): ProjectRiskDTO {
  return {
    id: record.id,
    projectId: record.projectId,
    analysisId: record.analysisId,
    title: record.title,
    description: record.description,
    relatedFindingId: record.relatedFindingId,
    relatedRequirement: record.relatedRequirement,
    evidenceOrReason: record.evidenceOrReason,
    riskLevel: (record.riskLevel as RiskLevel) || "Medium",
    mitigation: record.mitigation,
    status: (record.status as RiskStatus) || "Open",
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function mapDoDItem(record: {
  id: string;
  definitionOfDoneId: string;
  projectId: string;
  sourceFindingId: string | null;
  relatedRequirement: string;
  criterion: string;
  needsClarification: boolean;
  status: string;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}): DoDItemDTO {
  return {
    id: record.id,
    definitionOfDoneId: record.definitionOfDoneId,
    projectId: record.projectId,
    sourceFindingId: record.sourceFindingId,
    relatedRequirement: record.relatedRequirement,
    criterion: record.criterion,
    needsClarification: record.needsClarification,
    status: record.status === "Completed" ? "Completed" : "Pending",
    sortOrder: record.sortOrder,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function mapDefinitionOfDone(record: {
  id: string;
  projectId: string;
  analysisId: string | null;
  title: string;
  summary: string;
  createdAt: Date;
  updatedAt: Date;
  items: Array<Parameters<typeof mapDoDItem>[0]>;
}): DefinitionOfDoneDTO {
  const items = record.items.map(mapDoDItem);
  const total = items.length;
  const completed = items.filter((i) => i.status === "Completed").length;
  const pending = total - completed;
  const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);

  return {
    id: record.id,
    projectId: record.projectId,
    analysisId: record.analysisId,
    title: record.title,
    summary: record.summary,
    items,
    metrics: { total, completed, pending, percentage },
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function buildSummaryDTO(params: {
  projectId: string;
  projectName: string;
  analysisId: string | null;
  analysisVersion: number | null;
  languageAnalysis: LanguageAnalysisDTO | null;
  conflicts: RequirementConflictDTO[];
  risks: ProjectRiskDTO[];
  definitionOfDone: DefinitionOfDoneDTO | null;
}): IntelligenceSummaryDTO {
  const { conflicts, risks } = params;
  return {
    projectId: params.projectId,
    projectName: params.projectName,
    analysisId: params.analysisId,
    analysisVersion: params.analysisVersion,
    needsGeneration:
      Boolean(params.analysisId) && params.definitionOfDone === null,
    languageAnalysis: params.languageAnalysis,
    conflicts,
    conflictMetrics: {
      total: conflicts.length,
      detected: conflicts.filter((c) => c.status === "Detected").length,
      underReview: conflicts.filter((c) => c.status === "Under Review").length,
      resolved: conflicts.filter((c) => c.status === "Resolved").length,
      unresolved: conflicts.filter((c) => c.status !== "Resolved").length,
    },
    risks,
    riskMetrics: {
      total: risks.length,
      low: risks.filter((r) => r.riskLevel === "Low").length,
      medium: risks.filter((r) => r.riskLevel === "Medium").length,
      high: risks.filter((r) => r.riskLevel === "High").length,
      open: risks.filter((r) => r.status === "Open").length,
      inProgress: risks.filter((r) => r.status === "In Progress").length,
      resolved: risks.filter((r) => r.status === "Resolved").length,
    },
    definitionOfDone: params.definitionOfDone,
  };
}

export async function getIntelligenceSummaryForOwner(
  params: { projectId: string; userId: string; analysisId?: string },
  db?: PrismaClient
): Promise<IntelligenceSummaryDTO> {
  const runRead = async () => {
    const client = db ?? getDb();
    return Promise.all([
      client.project.findUnique({
        where: { id: params.projectId },
        select: { id: true, userId: true, name: true, originalRequest: true },
      }),
      params.analysisId
        ? client.analysis.findFirst({
            where: { id: params.analysisId, projectId: params.projectId },
            include: {
              languageAnalyses: { take: 1 },
              requirementConflicts: { orderBy: { createdAt: "asc" } },
              projectRisks: { orderBy: { createdAt: "asc" } },
              definitionsOfDone: {
                take: 1,
                include: { items: { orderBy: { sortOrder: "asc" } } },
              },
            },
          })
        : client.analysis.findFirst({
            where: { projectId: params.projectId },
            orderBy: { version: "desc" },
            include: {
              languageAnalyses: { take: 1 },
              requirementConflicts: { orderBy: { createdAt: "asc" } },
              projectRisks: { orderBy: { createdAt: "asc" } },
              definitionsOfDone: {
                take: 1,
                include: { items: { orderBy: { sortOrder: "asc" } } },
              },
            },
          }),
    ]);
  };
  const [project, targetAnalysis] = db
    ? await runRead()
    : await withDbRetry(runRead);

  if (!project) throw new ProjectNotFoundError();
  if (project.userId !== params.userId) throw new ProjectForbiddenError();

  if (!targetAnalysis) {
    return buildSummaryDTO({
      projectId: project.id,
      projectName: project.name,
      analysisId: null,
      analysisVersion: null,
      languageAnalysis: null,
      conflicts: [],
      risks: [],
      definitionOfDone: null,
    });
  }

  let languageRow = targetAnalysis.languageAnalyses[0] ?? null;
  if (!languageRow) {
    const detected = detectClientRequestLanguage(project.originalRequest);
    const runUpsert = async () => {
      const client = db ?? getDb();
      return client.languageAnalysis.upsert({
        where: { analysisId: targetAnalysis.id },
        update: {
          detectedLanguage: detected.detectedLanguage,
          primaryLanguage: detected.primaryLanguage,
          secondaryLanguage: detected.secondaryLanguage,
          isMixedLanguage: detected.isMixedLanguage,
          supported: detected.supported,
          confidence: detected.confidence,
          analysisStatus: detected.analysisStatus,
          warningMessage: detected.warningMessage,
        },
        create: {
          projectId: project.id,
          analysisId: targetAnalysis.id,
          detectedLanguage: detected.detectedLanguage,
          primaryLanguage: detected.primaryLanguage,
          secondaryLanguage: detected.secondaryLanguage,
          isMixedLanguage: detected.isMixedLanguage,
          supported: detected.supported,
          confidence: detected.confidence,
          analysisStatus: detected.analysisStatus,
          warningMessage: detected.warningMessage,
        },
      });
    };
    languageRow = db ? await runUpsert() : await withDbRetry(runUpsert);
  }

  return buildSummaryDTO({
    projectId: project.id,
    projectName: project.name,
    analysisId: targetAnalysis.id,
    analysisVersion: targetAnalysis.version,
    languageAnalysis: mapLanguageAnalysis(languageRow),
    conflicts: targetAnalysis.requirementConflicts.map(mapConflict),
    risks: targetAnalysis.projectRisks.map(mapRisk),
    definitionOfDone: targetAnalysis.definitionsOfDone[0]
      ? mapDefinitionOfDone(targetAnalysis.definitionsOfDone[0])
      : null,
  });
}

function findingsFingerprint(findings: VerifiedFinding[]): string {
  return JSON.stringify(
    findings.map((f) => ({
      id: f.id,
      status: f.status,
      title: f.title,
      description: f.description,
      quote: f.evidence?.quote ?? null,
    }))
  );
}

export async function runAndSaveProjectIntelligence(
  params: {
    projectId: string;
    userId: string;
    analysisId?: string;
    forceRefresh?: boolean;
    intelligenceGenerator?: (p: {
      projectName: string;
      originalRequest: string;
      findings: VerifiedFinding[];
      approvedRequirementIds?: string[];
    }) => Promise<GeneratedIntelligenceResult>;
  },
  db?: PrismaClient
): Promise<IntelligenceSummaryDTO> {
  const analysisInclude = {
    requirementApprovals: {
      where: { status: "Approved" },
      select: { requirementId: true, updatedAt: true },
    },
    definitionsOfDone: {
      take: 1,
      select: { id: true, updatedAt: true },
    },
    requestVersions: {
      take: 1,
      select: { requestText: true },
    },
  };

  const loadTarget = async () => {
    const client = db ?? getDb();
    return Promise.all([
      client.project.findUnique({
        where: { id: params.projectId },
        select: { id: true, userId: true, name: true, originalRequest: true },
      }),
      params.analysisId
        ? client.analysis.findFirst({
            where: { id: params.analysisId, projectId: params.projectId },
            include: analysisInclude,
          })
        : client.analysis.findFirst({
            where: { projectId: params.projectId },
            orderBy: { version: "desc" },
            include: analysisInclude,
          }),
    ]);
  };
  const [project, targetAnalysis] = db
    ? await loadTarget()
    : await withDbRetry(loadTarget);

  if (!project) throw new ProjectNotFoundError();
  if (project.userId !== params.userId) throw new ProjectForbiddenError();
  if (!targetAnalysis) {
    throw new ProjectNotFoundError(
      "No analysis exists for this project yet. Run requirement analysis first."
    );
  }

  const existingDod = targetAnalysis.definitionsOfDone[0] ?? null;
  const approvedIds = targetAnalysis.requirementApprovals.map(
    (a) => a.requirementId
  );

  if (existingDod && !params.intelligenceGenerator) {
    const hasApprovalUpdates = targetAnalysis.requirementApprovals.some(
      (a) => a.updatedAt > existingDod.updatedAt
    );

    if (!params.forceRefresh || !hasApprovalUpdates) {
      return getIntelligenceSummaryForOwner(
        {
          projectId: params.projectId,
          userId: params.userId,
          analysisId: targetAnalysis.id,
        },
        db
      );
    }

    // Approvals changed since DoD was generated: keep existing risks & conflicts
    // untouched and only clear needsClarification on newly approved requirements.
    const syncApprovals = async () => {
      const client = db ?? getDb();
      await client.$transaction(async (tx) => {
        if (approvedIds.length > 0) {
          await tx.doDItem.updateMany({
            where: {
              definitionOfDoneId: existingDod.id,
              sourceFindingId: { in: approvedIds },
              needsClarification: true,
            },
            data: { needsClarification: false },
          });
        }
        await tx.definitionOfDone.update({
          where: { id: existingDod.id },
          data: { updatedAt: new Date() },
        });
      });
    };
    if (db) {
      await syncApprovals();
    } else {
      await withDbRetry(syncApprovals);
    }

    return getIntelligenceSummaryForOwner(
      {
        projectId: params.projectId,
        userId: params.userId,
        analysisId: targetAnalysis.id,
      },
      db
    );
  }

  const requestText =
    targetAnalysis.requestVersions[0]?.requestText ?? project.originalRequest;
  const findings =
    (targetAnalysis.findings as unknown as VerifiedFinding[]) ?? [];
  const normalizedRequest = normalizeClientRequest(requestText);
  const currentFingerprint = findingsFingerprint(findings);

  const detectedLang = detectClientRequestLanguage(requestText);

  let generated: GeneratedIntelligenceResult | null = null;

  // If a prior analysis on this project already generated intelligence for the
  // exact same normalized request text and findings, reuse it verbatim so counts
  // (risks, conflicts, DoD) never drift across re-runs.
  if (!params.intelligenceGenerator) {
    const findMatchingSnapshot = async () => {
      const client = db ?? getDb();
      return client.analysis.findMany({
        where: {
          projectId: params.projectId,
          id: { not: targetAnalysis.id },
          definitionsOfDone: { some: {} },
        },
        orderBy: { version: "desc" },
        take: 5,
        include: {
          requestVersions: { take: 1, select: { requestText: true } },
          requirementConflicts: { orderBy: { createdAt: "asc" } },
          projectRisks: { orderBy: { createdAt: "asc" } },
          definitionsOfDone: {
            take: 1,
            include: { items: { orderBy: { sortOrder: "asc" } } },
          },
        },
      });
    };

    const priorAnalyses = db
      ? await findMatchingSnapshot()
      : await withDbRetry(findMatchingSnapshot);

    const matchedPrior = priorAnalyses.find((prior) => {
      const priorText =
        prior.requestVersions[0]?.requestText ?? project.originalRequest;
      const priorFindings =
        (prior.findings as unknown as VerifiedFinding[]) ?? [];
      return (
        normalizeClientRequest(priorText) === normalizedRequest &&
        findingsFingerprint(priorFindings) === currentFingerprint
      );
    });

    if (matchedPrior && matchedPrior.definitionsOfDone[0]) {
      const priorDod = matchedPrior.definitionsOfDone[0];
      generated = {
        conflicts: matchedPrior.requirementConflicts.map((c) => ({
          requirementAId: c.requirementAId,
          requirementATitle: c.requirementATitle,
          requirementAQuote: c.requirementAQuote,
          requirementBId: c.requirementBId,
          requirementBTitle: c.requirementBTitle,
          requirementBQuote: c.requirementBQuote,
          explanation: c.explanation,
          severity: c.severity as ConflictSeverity,
          clarificationQuestion: c.clarificationQuestion,
        })),
        risks: matchedPrior.projectRisks.map((r) => ({
          title: r.title,
          description: r.description,
          relatedFindingId: r.relatedFindingId,
          relatedRequirement: r.relatedRequirement,
          evidenceOrReason: r.evidenceOrReason,
          riskLevel: r.riskLevel as RiskLevel,
          mitigation: r.mitigation,
        })),
        definitionOfDoneSummary: priorDod.summary,
        definitionOfDoneItems: priorDod.items.map((item, idx) => ({
          sourceFindingId: item.sourceFindingId,
          relatedRequirement: item.relatedRequirement,
          criterion: item.criterion,
          needsClarification:
            item.sourceFindingId && approvedIds.includes(item.sourceFindingId)
              ? false
              : item.needsClarification,
          status: item.status === "Completed" ? "Completed" : "Pending",
          sortOrder: idx,
        })),
      };
    }
  }

  if (!generated) {
    const runGenerator =
      params.intelligenceGenerator ?? generateProjectIntelligence;
    generated = await runGenerator({
      projectName: project.name,
      originalRequest: requestText,
      findings,
      approvedRequirementIds: approvedIds,
    });
  }

  const saveResults = async () => {
    const client = db ?? getDb();
    await client.$transaction(async (tx) => {
    await tx.languageAnalysis.upsert({
      where: { analysisId: targetAnalysis.id },
      update: {
        detectedLanguage: detectedLang.detectedLanguage,
        primaryLanguage: detectedLang.primaryLanguage,
        secondaryLanguage: detectedLang.secondaryLanguage,
        isMixedLanguage: detectedLang.isMixedLanguage,
        supported: detectedLang.supported,
        confidence: detectedLang.confidence,
        analysisStatus: detectedLang.analysisStatus,
        warningMessage: detectedLang.warningMessage,
      },
      create: {
        projectId: project.id,
        analysisId: targetAnalysis.id,
        detectedLanguage: detectedLang.detectedLanguage,
        primaryLanguage: detectedLang.primaryLanguage,
        secondaryLanguage: detectedLang.secondaryLanguage,
        isMixedLanguage: detectedLang.isMixedLanguage,
        supported: detectedLang.supported,
        confidence: detectedLang.confidence,
        analysisStatus: detectedLang.analysisStatus,
        warningMessage: detectedLang.warningMessage,
      },
    });

    await tx.requirementConflict.deleteMany({
      where: { analysisId: targetAnalysis.id },
    });
    if (generated.conflicts.length > 0) {
      await tx.requirementConflict.createMany({
        data: generated.conflicts.map((c) => ({
          projectId: project.id,
          analysisId: targetAnalysis.id,
          requirementAId: c.requirementAId,
          requirementATitle: c.requirementATitle,
          requirementAQuote: c.requirementAQuote,
          requirementBId: c.requirementBId,
          requirementBTitle: c.requirementBTitle,
          requirementBQuote: c.requirementBQuote,
          explanation: c.explanation,
          severity: c.severity,
          clarificationQuestion: c.clarificationQuestion,
          status: "Detected",
        })),
      });
    }

    await tx.projectRisk.deleteMany({
      where: { analysisId: targetAnalysis.id },
    });
    if (generated.risks.length > 0) {
      await tx.projectRisk.createMany({
        data: generated.risks.map((r) => ({
          projectId: project.id,
          analysisId: targetAnalysis.id,
          title: r.title,
          description: r.description,
          relatedFindingId: r.relatedFindingId,
          relatedRequirement: r.relatedRequirement,
          evidenceOrReason: r.evidenceOrReason,
          riskLevel: r.riskLevel,
          mitigation: r.mitigation,
          status: "Open",
        })),
      });
    }

    await tx.definitionOfDone.deleteMany({
      where: { analysisId: targetAnalysis.id },
    });
    const dod = await tx.definitionOfDone.create({
      data: {
        projectId: project.id,
        analysisId: targetAnalysis.id,
        title: `Definition of Done (v${targetAnalysis.version})`,
        summary: generated.definitionOfDoneSummary,
      },
    });

      if (generated.definitionOfDoneItems.length > 0) {
        await tx.doDItem.createMany({
          data: generated.definitionOfDoneItems.map((item) => ({
            definitionOfDoneId: dod.id,
            projectId: project.id,
            sourceFindingId: item.sourceFindingId,
            relatedRequirement: item.relatedRequirement,
            criterion: item.criterion,
            needsClarification: item.needsClarification,
            status: item.status,
            sortOrder: item.sortOrder,
          })),
        });
      }
    }, { maxWait: 10000, timeout: 25000 });
  };
  if (db) {
    await saveResults();
  } else {
    await withDbRetry(saveResults);
  }

  return getIntelligenceSummaryForOwner(
    {
      projectId: params.projectId,
      userId: params.userId,
      analysisId: targetAnalysis.id,
    },
    db
  );
}

export async function updateConflictStatus(
  params: {
    projectId: string;
    userId: string;
    conflictId: string;
    status: ConflictStatus;
    resolutionNote?: string | null;
  },
  db: PrismaClient = getDb()
): Promise<RequirementConflictDTO> {
  const [project, existing] = await Promise.all([
    db.project.findUnique({
      where: { id: params.projectId },
      select: { id: true, userId: true },
    }),
    db.requirementConflict.findFirst({
      where: { id: params.conflictId, projectId: params.projectId },
    }),
  ]);

  if (!project) throw new ProjectNotFoundError();
  if (project.userId !== params.userId) throw new ProjectForbiddenError();
  if (!existing) throw new ProjectNotFoundError("Conflict record not found.");

  const updated = await db.requirementConflict.update({
    where: { id: existing.id },
    data: {
      status: params.status,
      ...(params.resolutionNote !== undefined
        ? { resolutionNote: params.resolutionNote }
        : {}),
    },
  });

  return mapConflict(updated);
}

export async function updateRiskStatus(
  params: {
    projectId: string;
    userId: string;
    riskId: string;
    status: RiskStatus;
  },
  db: PrismaClient = getDb()
): Promise<ProjectRiskDTO> {
  const [project, existing] = await Promise.all([
    db.project.findUnique({
      where: { id: params.projectId },
      select: { id: true, userId: true },
    }),
    db.projectRisk.findFirst({
      where: { id: params.riskId, projectId: params.projectId },
    }),
  ]);

  if (!project) throw new ProjectNotFoundError();
  if (project.userId !== params.userId) throw new ProjectForbiddenError();
  if (!existing) throw new ProjectNotFoundError("Risk record not found.");

  const updated = await db.projectRisk.update({
    where: { id: existing.id },
    data: { status: params.status },
  });

  return mapRisk(updated);
}

export type DoDPatchAction =
  | { action: "toggle"; itemId: string; status: DoDItemStatus }
  | {
      action: "edit";
      itemId: string;
      criterion: string;
      relatedRequirement?: string;
    }
  | {
      action: "add";
      definitionOfDoneId: string;
      criterion: string;
      relatedRequirement: string;
      sourceFindingId?: string | null;
    }
  | { action: "delete"; itemId: string };

export async function patchDefinitionOfDone(
  params: {
    projectId: string;
    userId: string;
    patch: DoDPatchAction;
  },
  db: PrismaClient = getDb()
): Promise<DefinitionOfDoneDTO> {
  const project = await db.project.findUnique({
    where: { id: params.projectId },
    select: { id: true, userId: true },
  });
  if (!project) throw new ProjectNotFoundError();
  if (project.userId !== params.userId) throw new ProjectForbiddenError();

  let targetDodId: string;

  if (params.patch.action === "add") {
    const dod = await db.definitionOfDone.findFirst({
      where: {
        id: params.patch.definitionOfDoneId,
        projectId: params.projectId,
      },
      include: { items: { select: { sortOrder: true } } },
    });
    if (!dod) {
      throw new ProjectNotFoundError("Definition of Done record not found.");
    }
    const maxOrder = dod.items.reduce(
      (max, i) => Math.max(max, i.sortOrder),
      -1
    );
    await db.doDItem.create({
      data: {
        definitionOfDoneId: dod.id,
        projectId: params.projectId,
        sourceFindingId: params.patch.sourceFindingId ?? null,
        relatedRequirement: params.patch.relatedRequirement,
        criterion: params.patch.criterion,
        needsClarification: false,
        status: "Pending",
        sortOrder: maxOrder + 1,
      },
    });
    targetDodId = dod.id;
  } else {
    const item = await db.doDItem.findFirst({
      where: { id: params.patch.itemId, projectId: params.projectId },
    });
    if (!item) {
      throw new ProjectNotFoundError("Definition of Done item not found.");
    }
    targetDodId = item.definitionOfDoneId;

    if (params.patch.action === "toggle") {
      await db.doDItem.update({
        where: { id: item.id },
        data: { status: params.patch.status },
      });
    } else if (params.patch.action === "edit") {
      await db.doDItem.update({
        where: { id: item.id },
        data: {
          criterion: params.patch.criterion,
          ...(params.patch.relatedRequirement
            ? { relatedRequirement: params.patch.relatedRequirement }
            : {}),
        },
      });
    } else if (params.patch.action === "delete") {
      await db.doDItem.delete({ where: { id: item.id } });
    }
  }

  const updatedDod = await db.definitionOfDone.findUniqueOrThrow({
    where: { id: targetDodId },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });

  return mapDefinitionOfDone(updatedDod);
}
