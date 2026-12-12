import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { analyzeClientRequest } from "@/lib/ai/analyzer";
import { DuplicateSubmissionError } from "@/lib/collaboration/errors";
import {
  getDb,
  ProjectForbiddenError,
  ProjectNotFoundError,
  withDbRetry,
} from "@/lib/db";
import type {
  ProjectBrief,
  ValidatedAnalysisResult,
  VerifiedFinding,
} from "@/types/analysis";
import type {
  BriefDiffDTO,
  BriefVersionDTO,
  ComparisonStatus,
  RequestVersionDTO,
  RequirementDiffItem,
  ScopeChangeDTO,
  ScopeClassification,
  ScopeImpactType,
  ScopeReviewStatus,
  VersionComparisonDTO,
  VersionsWorkspaceDTO,
} from "@/types/versions";
import {
  compareRequestVersions,
  type ComparisonEngineResult,
  computeBriefDiff,
  type VersionComparisonInput,
} from "./comparator";

function mapRequestVersion(record: {
  id: string;
  projectId: string;
  analysisId: string | null;
  versionNumber: number;
  requestText: string;
  projectOverview: string;
  structuredRequirements: unknown;
  submittedByUserId: string | null;
  submittedByEmail: string | null;
  createdAt: Date;
}): RequestVersionDTO {
  return {
    id: record.id,
    projectId: record.projectId,
    analysisId: record.analysisId,
    versionNumber: record.versionNumber,
    requestText: record.requestText,
    projectOverview: record.projectOverview,
    structuredRequirements:
      (record.structuredRequirements as VerifiedFinding[] | null) ?? [],
    submittedByUserId: record.submittedByUserId,
    submittedByEmail: record.submittedByEmail,
    createdAt: record.createdAt.toISOString(),
  };
}

function mapBriefVersion(record: {
  id: string;
  projectId: string;
  requestVersionId: string;
  analysisId: string | null;
  versionNumber: number;
  briefData: unknown;
  changeNote: string;
  createdByUserId: string | null;
  createdAt: Date;
  requestVersion?: { versionNumber: number } | null;
}): BriefVersionDTO {
  return {
    id: record.id,
    projectId: record.projectId,
    requestVersionId: record.requestVersionId,
    requestVersionNumber: record.requestVersion?.versionNumber,
    analysisId: record.analysisId,
    versionNumber: record.versionNumber,
    briefData: record.briefData as ProjectBrief,
    changeNote: record.changeNote,
    createdByUserId: record.createdByUserId,
    createdAt: record.createdAt.toISOString(),
  };
}

function mapScopeChange(record: {
  id: string;
  projectId: string;
  comparisonId: string;
  previousVersionId: string;
  currentVersionId: string;
  changeType: string;
  classification: string;
  impactType: string;
  requirementId: string;
  requirementTitle: string;
  previousRequirement: string | null;
  updatedRequirement: string | null;
  explanation: string;
  previousQuote: string | null;
  updatedQuote: string | null;
  quoteVersion: number | null;
  affectedDeliverables: unknown;
  needsOwnerReview: boolean;
  reviewStatus: string;
  createdAt: Date;
}): ScopeChangeDTO {
  return {
    id: record.id,
    projectId: record.projectId,
    comparisonId: record.comparisonId,
    previousVersionId: record.previousVersionId,
    currentVersionId: record.currentVersionId,
    changeType: record.changeType as Exclude<ComparisonStatus, "Unchanged">,
    classification: record.classification as ScopeClassification,
    impactType: record.impactType as ScopeImpactType,
    requirementId: record.requirementId,
    requirementTitle: record.requirementTitle,
    previousRequirement: record.previousRequirement,
    updatedRequirement: record.updatedRequirement,
    explanation: record.explanation,
    previousQuote: record.previousQuote,
    updatedQuote: record.updatedQuote,
    quoteVersion: record.quoteVersion,
    affectedDeliverables:
      (record.affectedDeliverables as string[] | null) ?? [],
    needsOwnerReview: record.needsOwnerReview,
    reviewStatus: record.reviewStatus as ScopeReviewStatus,
    createdAt: record.createdAt.toISOString(),
  };
}

function mapVersionComparison(record: {
  id: string;
  projectId: string;
  previousVersionId: string;
  currentVersionId: string;
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  unchangedCount: number;
  needsReviewCount: number;
  scopeImpactCount: number;
  affectedDeliverables: unknown;
  summaryText: string;
  comparisonItems: unknown;
  createdAt: Date;
  previousVersion?: { versionNumber: number } | null;
  currentVersion?: { versionNumber: number } | null;
  scopeChanges?: Array<Parameters<typeof mapScopeChange>[0]>;
}): VersionComparisonDTO {
  return {
    id: record.id,
    projectId: record.projectId,
    previousVersionId: record.previousVersionId,
    currentVersionId: record.currentVersionId,
    previousVersionNumber: record.previousVersion?.versionNumber,
    currentVersionNumber: record.currentVersion?.versionNumber,
    addedCount: record.addedCount,
    removedCount: record.removedCount,
    modifiedCount: record.modifiedCount,
    unchangedCount: record.unchangedCount,
    needsReviewCount: record.needsReviewCount,
    scopeImpactCount: record.scopeImpactCount,
    affectedDeliverables:
      (record.affectedDeliverables as string[] | null) ?? [],
    summaryText: record.summaryText,
    comparisonItems:
      (record.comparisonItems as RequirementDiffItem[] | null) ?? [],
    scopeChanges: (record.scopeChanges ?? []).map(mapScopeChange),
    createdAt: record.createdAt.toISOString(),
  };
}

async function assertProjectOwnership(
  projectId: string,
  userId: string,
  db: PrismaClient
) {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      userId: true,
      name: true,
      originalRequest: true,
      createdAt: true,
    },
  });
  if (!project) throw new ProjectNotFoundError();
  if (project.userId !== userId) throw new ProjectForbiddenError();
  return project;
}

/**
 * Ensures any existing project/analyses created before Module 2 have
 * corresponding immutable RequestVersion & BriefVersion records.
 */
export async function ensureInitialVersionsForProject(
  projectId: string,
  db: PrismaClient = getDb()
): Promise<void> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    include: {
      analyses: { orderBy: { version: "asc" } },
      requestVersions: { orderBy: { versionNumber: "asc" } },
      briefVersions: { orderBy: { versionNumber: "asc" } },
    },
  });
  if (!project) return;

  const existingByVersionNum = new Map(
    project.requestVersions.map((rv) => [rv.versionNumber, rv])
  );
  const existingBriefByAnalysisId = new Set(
    project.briefVersions
      .map((bv) => bv.analysisId)
      .filter((id): id is string => Boolean(id))
  );
  let maxBriefVersionNum = project.briefVersions.reduce(
    (max, bv) => Math.max(max, bv.versionNumber),
    0
  );

  // Backfill v1 even if the project had no analyses yet
  if (project.analyses.length === 0 && !existingByVersionNum.has(1)) {
    await db.requestVersion.create({
      data: {
        projectId: project.id,
        analysisId: null,
        versionNumber: 1,
        requestText: project.originalRequest,
        projectOverview: "",
        structuredRequirements: [] as unknown as Prisma.InputJsonValue,
        submittedByUserId: project.userId,
        createdAt: project.createdAt,
      },
    });
    return;
  }

  for (const analysis of project.analyses) {
    const existingReq = existingByVersionNum.get(analysis.version);
    if (existingReq) {
      // If a pre-analysis placeholder v1 existed with analysisId === null, upgrade it once analysis runs
      if (existingReq.analysisId === null) {
        await db.requestVersion.update({
          where: { id: existingReq.id },
          data: {
            analysisId: analysis.id,
            requestText: project.originalRequest,
            projectOverview: analysis.projectOverview,
            structuredRequirements:
              analysis.findings as unknown as Prisma.InputJsonValue,
          },
        });
        if (!existingBriefByAnalysisId.has(analysis.id)) {
          maxBriefVersionNum += 1;
          await db.briefVersion.create({
            data: {
              projectId: project.id,
              requestVersionId: existingReq.id,
              analysisId: analysis.id,
              versionNumber: maxBriefVersionNum,
              briefData: analysis.brief as unknown as Prisma.InputJsonValue,
              changeNote:
                analysis.version === 1
                  ? "Initial project brief (v1)"
                  : `Brief synced from analysis v${analysis.version}`,
              createdByUserId: project.userId,
              createdAt: analysis.createdAt,
            },
          });
        }
      }
      continue;
    }

    const reqVersion = await db.requestVersion.create({
      data: {
        projectId: project.id,
        analysisId: analysis.id,
        versionNumber: analysis.version,
        requestText: project.originalRequest,
        projectOverview: analysis.projectOverview,
        structuredRequirements:
          analysis.findings as unknown as Prisma.InputJsonValue,
        submittedByUserId: project.userId,
        createdAt: analysis.createdAt,
      },
    });

    maxBriefVersionNum += 1;
    await db.briefVersion.create({
      data: {
        projectId: project.id,
        requestVersionId: reqVersion.id,
        analysisId: analysis.id,
        versionNumber: maxBriefVersionNum,
        briefData: analysis.brief as unknown as Prisma.InputJsonValue,
        changeNote:
          analysis.version === 1
            ? "Initial project brief (v1)"
            : `Brief synced from analysis v${analysis.version}`,
        createdByUserId: project.userId,
        createdAt: analysis.createdAt,
      },
    });
  }
}

function buildScopeChangeRows(params: {
  projectId: string;
  comparisonId: string;
  previousVersionId: string;
  currentVersionId: string;
  previousVersionNumber: number;
  currentVersionNumber: number;
  result: ComparisonEngineResult;
}) {
  return params.result.items
    .filter((item) => item.status !== "Unchanged")
    .map((item) => ({
      projectId: params.projectId,
      comparisonId: params.comparisonId,
      previousVersionId: params.previousVersionId,
      currentVersionId: params.currentVersionId,
      changeType: item.status,
      classification: item.classification,
      impactType: item.impactType,
      requirementId:
        item.currentFindingId || item.previousFindingId || item.id,
      requirementTitle: item.title,
      previousRequirement: item.previousRequirement,
      updatedRequirement: item.updatedRequirement,
      explanation: item.explanation,
      previousQuote: item.previousQuote,
      updatedQuote: item.updatedQuote,
      quoteVersion: item.updatedQuote
        ? params.currentVersionNumber
        : item.previousQuote
          ? params.previousVersionNumber
          : null,
      affectedDeliverables:
        item.affectedDeliverables as unknown as Prisma.InputJsonValue,
      needsOwnerReview: item.needsOwnerReview,
      reviewStatus: item.needsOwnerReview
        ? "Pending Review"
        : item.classification === "Scope Change"
          ? "Pending Review"
          : "No Action Needed",
    }));
}

export async function listVersionsWorkspace(
  params: { projectId: string; userId: string },
  db?: PrismaClient
): Promise<VersionsWorkspaceDTO> {
  const runRead = async () => {
    const client = db ?? getDb();
    return Promise.all([
      client.project.findUnique({
        where: { id: params.projectId },
        select: {
          id: true,
          userId: true,
          name: true,
          originalRequest: true,
          createdAt: true,
          _count: { select: { analyses: true } },
        },
      }),
      client.requestVersion.findMany({
        where: { projectId: params.projectId },
        orderBy: { versionNumber: "desc" },
      }),
      client.briefVersion.findMany({
        where: { projectId: params.projectId },
        orderBy: { versionNumber: "desc" },
        include: { requestVersion: { select: { versionNumber: true } } },
      }),
      client.versionComparison.findMany({
        where: { projectId: params.projectId },
        orderBy: { createdAt: "desc" },
        include: {
          previousVersion: { select: { versionNumber: true } },
          currentVersion: { select: { versionNumber: true } },
          scopeChanges: { orderBy: { createdAt: "asc" } },
        },
      }),
      client.scopeChange.findMany({
        where: { projectId: params.projectId },
        orderBy: { createdAt: "desc" },
      }),
    ]);
  };
  const [
    project,
    versions,
    briefVersions,
    comparisons,
    scopeChanges,
  ] = db ? await runRead() : await withDbRetry(runRead);

  if (!project) throw new ProjectNotFoundError();
  if (project.userId !== params.userId) throw new ProjectForbiddenError();

  const analysisCount = project._count.analyses;

  // Fast-path unanalyzed project with no version rows yet (avoids extra nested read)
  if (versions.length === 0 && analysisCount === 0) {
    const syncClient = db ?? getDb();
    const createdV1 = await syncClient.requestVersion.create({
      data: {
        projectId: project.id,
        analysisId: null,
        versionNumber: 1,
        requestText: project.originalRequest,
        projectOverview: "",
        structuredRequirements: [] as unknown as Prisma.InputJsonValue,
        submittedByUserId: project.userId,
        createdAt: project.createdAt,
      },
    });
    const mappedV1 = mapRequestVersion(createdV1);
    return {
      projectId: project.id,
      projectName: project.name,
      latestVersionNumber: mappedV1.versionNumber,
      versions: [mappedV1],
      briefVersions: [],
      comparisons: [],
      scopeChanges: [],
    };
  }

  // Only run backfill if versions haven't been synced yet or an unanalyzed placeholder v1 exists
  const hasUnsyncedPlaceholder =
    analysisCount > 0 && versions.some((v) => v.analysisId === null);
  if (
    versions.length === 0 ||
    versions.length < analysisCount ||
    hasUnsyncedPlaceholder
  ) {
    const syncClient = db ?? getDb();
    await ensureInitialVersionsForProject(params.projectId, syncClient);
    const [freshVersions, freshBriefs] = await Promise.all([
      syncClient.requestVersion.findMany({
        where: { projectId: params.projectId },
        orderBy: { versionNumber: "desc" },
      }),
      syncClient.briefVersion.findMany({
        where: { projectId: params.projectId },
        orderBy: { versionNumber: "desc" },
        include: { requestVersion: { select: { versionNumber: true } } },
      }),
    ]);
    const mappedVersions = freshVersions.map(mapRequestVersion);
    return {
      projectId: project.id,
      projectName: project.name,
      latestVersionNumber: mappedVersions[0]?.versionNumber ?? 0,
      versions: mappedVersions,
      briefVersions: freshBriefs.map(mapBriefVersion),
      comparisons: comparisons.map(mapVersionComparison),
      scopeChanges: scopeChanges.map(mapScopeChange),
    };
  }

  const mappedVersions = versions.map(mapRequestVersion);
  const latestVersionNumber = mappedVersions[0]?.versionNumber ?? 0;

  return {
    projectId: project.id,
    projectName: project.name,
    latestVersionNumber,
    versions: mappedVersions,
    briefVersions: briefVersions.map(mapBriefVersion),
    comparisons: comparisons.map(mapVersionComparison),
    scopeChanges: scopeChanges.map(mapScopeChange),
  };
}

export async function getRequestVersionDetail(
  params: { projectId: string; versionId: string; userId: string },
  db: PrismaClient = getDb()
): Promise<{
  version: RequestVersionDTO;
  briefVersions: BriefVersionDTO[];
  comparisonWithPrevious: VersionComparisonDTO | null;
}> {
  await assertProjectOwnership(params.projectId, params.userId, db);
  await ensureInitialVersionsForProject(params.projectId, db);

  const version = await db.requestVersion.findFirst({
    where: { id: params.versionId, projectId: params.projectId },
  });
  if (!version) {
    throw new ProjectNotFoundError("Request version not found.");
  }

  const [briefVersions, comparison] = await Promise.all([
    db.briefVersion.findMany({
      where: { requestVersionId: version.id, projectId: params.projectId },
      orderBy: { versionNumber: "desc" },
      include: { requestVersion: { select: { versionNumber: true } } },
    }),
    db.versionComparison.findFirst({
      where: { currentVersionId: version.id, projectId: params.projectId },
      orderBy: { createdAt: "desc" },
      include: {
        previousVersion: { select: { versionNumber: true } },
        currentVersion: { select: { versionNumber: true } },
        scopeChanges: { orderBy: { createdAt: "asc" } },
      },
    }),
  ]);

  return {
    version: mapRequestVersion(version),
    briefVersions: briefVersions.map(mapBriefVersion),
    comparisonWithPrevious: comparison
      ? mapVersionComparison(comparison)
      : null,
  };
}

export async function createNewRequestVersion(
  params: {
    projectId: string;
    userId: string;
    userEmail?: string;
    updatedRequest: string;
    projectName?: string;
    analyzer?: (p: {
      projectName: string;
      originalRequest: string;
    }) => Promise<ValidatedAnalysisResult>;
    comparator?: (p: {
      previous: VersionComparisonInput;
      current: VersionComparisonInput;
    }) => Promise<ComparisonEngineResult>;
  },
  db: PrismaClient = getDb()
): Promise<{
  version: RequestVersionDTO;
  briefVersion: BriefVersionDTO;
  comparison: VersionComparisonDTO | null;
  scopeChanges: ScopeChangeDTO[];
}> {
  const project = await assertProjectOwnership(
    params.projectId,
    params.userId,
    db
  );
  await ensureInitialVersionsForProject(params.projectId, db);

  const latestVersion = await db.requestVersion.findFirst({
    where: { projectId: params.projectId },
    orderBy: { versionNumber: "desc" },
  });

  const normalizedIncoming = params.updatedRequest.trim();
  if (
    latestVersion &&
    latestVersion.requestText.trim() === normalizedIncoming
  ) {
    throw new DuplicateSubmissionError(
      "The updated client request matches the latest saved version."
    );
  }

  const runAnalysis = params.analyzer ?? analyzeClientRequest;
  const runComparison = params.comparator ?? compareRequestVersions;

  const targetName = params.projectName?.trim() || project.name;
  const analysisResult = await runAnalysis({
    projectName: targetName,
    originalRequest: normalizedIncoming,
  });

  const nextVersionNumber = (latestVersion?.versionNumber ?? 0) + 1;

  let comparisonResult: ComparisonEngineResult | null = null;
  if (latestVersion) {
    comparisonResult = await runComparison({
      previous: {
        versionNumber: latestVersion.versionNumber,
        requestText: latestVersion.requestText,
        findings:
          (latestVersion.structuredRequirements as unknown as VerifiedFinding[]) ??
          [],
      },
      current: {
        versionNumber: nextVersionNumber,
        requestText: normalizedIncoming,
        findings: analysisResult.findings,
      },
    });
  }

  const saved = await db.$transaction(async (tx) => {
    const latestAnalysis = await tx.analysis.findFirst({
      where: { projectId: params.projectId },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const nextAnalysisVersion = Math.max(
      (latestAnalysis?.version ?? 0) + 1,
      nextVersionNumber
    );

    await tx.project.update({
      where: { id: params.projectId },
      data: {
        name: targetName,
        originalRequest: normalizedIncoming,
        updatedAt: new Date(),
      },
    });

    const createdAnalysis = await tx.analysis.create({
      data: {
        projectId: params.projectId,
        version: nextAnalysisVersion,
        projectOverview: analysisResult.projectOverview,
        findings: analysisResult.findings as unknown as Prisma.InputJsonValue,
        questions: analysisResult.questions as unknown as Prisma.InputJsonValue,
        brief: analysisResult.brief as unknown as Prisma.InputJsonValue,
        verificationSummary:
          analysisResult.verificationSummary as unknown as Prisma.InputJsonValue,
        modelUsed: analysisResult.modelUsed,
      },
    });

    const createdReqVersion = await tx.requestVersion.create({
      data: {
        projectId: params.projectId,
        analysisId: createdAnalysis.id,
        versionNumber: nextVersionNumber,
        requestText: normalizedIncoming,
        projectOverview: analysisResult.projectOverview,
        structuredRequirements:
          analysisResult.findings as unknown as Prisma.InputJsonValue,
        submittedByUserId: params.userId,
        submittedByEmail: params.userEmail ?? null,
      },
    });

    const latestBrief = await tx.briefVersion.findFirst({
      where: { projectId: params.projectId },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });
    const nextBriefNumber = (latestBrief?.versionNumber ?? 0) + 1;

    const createdBriefVersion = await tx.briefVersion.create({
      data: {
        projectId: params.projectId,
        requestVersionId: createdReqVersion.id,
        analysisId: createdAnalysis.id,
        versionNumber: nextBriefNumber,
        briefData: analysisResult.brief as unknown as Prisma.InputJsonValue,
        changeNote: `Generated from Request v${nextVersionNumber}`,
        createdByUserId: params.userId,
      },
      include: { requestVersion: { select: { versionNumber: true } } },
    });

    // Additive checklist sync (never overwrite or delete existing items)
    const existingItems = await tx.checklistItem.findMany({
      where: { projectId: params.projectId },
      select: { title: true },
    });
    const existingTitles = new Set(
      existingItems.map((i) => i.title.trim().toLowerCase())
    );
    const newChecklistItems = analysisResult.checklistDraft.filter(
      (item) => !existingTitles.has(item.title.trim().toLowerCase())
    );
    if (newChecklistItems.length > 0) {
      await tx.checklistItem.createMany({
        data: newChecklistItems.map((item) => ({
          projectId: params.projectId,
          title: item.title,
          description: item.description,
          completed: false,
          sourceFindingId: item.sourceFindingId,
        })),
      });
    }

    let createdComparison: VersionComparisonDTO | null = null;
    let createdScopeChanges: ScopeChangeDTO[] = [];

    if (latestVersion && comparisonResult) {
      const compRow = await tx.versionComparison.create({
        data: {
          projectId: params.projectId,
          previousVersionId: latestVersion.id,
          currentVersionId: createdReqVersion.id,
          addedCount: comparisonResult.addedCount,
          removedCount: comparisonResult.removedCount,
          modifiedCount: comparisonResult.modifiedCount,
          unchangedCount: comparisonResult.unchangedCount,
          needsReviewCount: comparisonResult.needsReviewCount,
          scopeImpactCount: comparisonResult.scopeImpactCount,
          affectedDeliverables:
            comparisonResult.affectedDeliverables as unknown as Prisma.InputJsonValue,
          summaryText: comparisonResult.summaryText,
          comparisonItems:
            comparisonResult.items as unknown as Prisma.InputJsonValue,
        },
        include: {
          previousVersion: { select: { versionNumber: true } },
          currentVersion: { select: { versionNumber: true } },
        },
      });

      const scopeRows = buildScopeChangeRows({
        projectId: params.projectId,
        comparisonId: compRow.id,
        previousVersionId: latestVersion.id,
        currentVersionId: createdReqVersion.id,
        previousVersionNumber: latestVersion.versionNumber,
        currentVersionNumber: createdReqVersion.versionNumber,
        result: comparisonResult,
      });

      if (scopeRows.length > 0) {
        await tx.scopeChange.createMany({ data: scopeRows });
      }

      const persistedScopeChanges = await tx.scopeChange.findMany({
        where: { comparisonId: compRow.id },
        orderBy: { createdAt: "asc" },
      });

      createdScopeChanges = persistedScopeChanges.map(mapScopeChange);
      createdComparison = {
        ...mapVersionComparison(compRow),
        scopeChanges: createdScopeChanges,
      };
    }

    return {
      version: mapRequestVersion(createdReqVersion),
      briefVersion: mapBriefVersion(createdBriefVersion),
      comparison: createdComparison,
      scopeChanges: createdScopeChanges,
    };
  });

  return saved;
}

export async function compareTwoRequestVersions(
  params: {
    projectId: string;
    userId: string;
    previousVersionId: string;
    currentVersionId: string;
    forceRefresh?: boolean;
    comparator?: (p: {
      previous: VersionComparisonInput;
      current: VersionComparisonInput;
    }) => Promise<ComparisonEngineResult>;
  },
  db: PrismaClient = getDb()
): Promise<{
  comparison: VersionComparisonDTO;
  briefDiff: BriefDiffDTO | null;
}> {
  const [project, prevVersion, currVersion, prevBrief, currBrief, existingComp] =
    await Promise.all([
      db.project.findUnique({
        where: { id: params.projectId },
        select: { id: true, userId: true },
      }),
      db.requestVersion.findFirst({
        where: { id: params.previousVersionId, projectId: params.projectId },
      }),
      db.requestVersion.findFirst({
        where: { id: params.currentVersionId, projectId: params.projectId },
      }),
      db.briefVersion.findFirst({
        where: {
          requestVersionId: params.previousVersionId,
          projectId: params.projectId,
        },
        orderBy: { versionNumber: "desc" },
      }),
      db.briefVersion.findFirst({
        where: {
          requestVersionId: params.currentVersionId,
          projectId: params.projectId,
        },
        orderBy: { versionNumber: "desc" },
      }),
      db.versionComparison.findUnique({
        where: {
          previousVersionId_currentVersionId: {
            previousVersionId: params.previousVersionId,
            currentVersionId: params.currentVersionId,
          },
        },
        include: {
          previousVersion: { select: { versionNumber: true } },
          currentVersion: { select: { versionNumber: true } },
          scopeChanges: { orderBy: { createdAt: "asc" } },
        },
      }),
    ]);

  if (!project) throw new ProjectNotFoundError();
  if (project.userId !== params.userId) throw new ProjectForbiddenError();

  if (!prevVersion || !currVersion) {
    throw new ProjectNotFoundError(
      "One or both selected request versions were not found for this project."
    );
  }

  const briefDiff =
    prevBrief && currBrief
      ? computeBriefDiff({
          previousBriefVersionId: prevBrief.id,
          currentBriefVersionId: currBrief.id,
          previousVersionNumber: prevBrief.versionNumber,
          currentVersionNumber: currBrief.versionNumber,
          previousBrief: prevBrief.briefData as unknown as ProjectBrief,
          currentBrief: currBrief.briefData as unknown as ProjectBrief,
        })
      : null;

  if (existingComp && !params.forceRefresh) {
    return {
      comparison: mapVersionComparison(existingComp),
      briefDiff,
    };
  }

  const runComparison = params.comparator ?? compareRequestVersions;
  const result = await runComparison({
    previous: {
      versionNumber: prevVersion.versionNumber,
      requestText: prevVersion.requestText,
      findings:
        (prevVersion.structuredRequirements as unknown as VerifiedFinding[]) ??
        [],
    },
    current: {
      versionNumber: currVersion.versionNumber,
      requestText: currVersion.requestText,
      findings:
        (currVersion.structuredRequirements as unknown as VerifiedFinding[]) ??
        [],
    },
  });

  const persisted = await db.$transaction(async (tx) => {
    if (existingComp) {
      await tx.scopeChange.deleteMany({
        where: { comparisonId: existingComp.id },
      });
      await tx.versionComparison.delete({ where: { id: existingComp.id } });
    }

    const created = await tx.versionComparison.create({
      data: {
        projectId: params.projectId,
        previousVersionId: prevVersion.id,
        currentVersionId: currVersion.id,
        addedCount: result.addedCount,
        removedCount: result.removedCount,
        modifiedCount: result.modifiedCount,
        unchangedCount: result.unchangedCount,
        needsReviewCount: result.needsReviewCount,
        scopeImpactCount: result.scopeImpactCount,
        affectedDeliverables:
          result.affectedDeliverables as unknown as Prisma.InputJsonValue,
        summaryText: result.summaryText,
        comparisonItems: result.items as unknown as Prisma.InputJsonValue,
      },
      include: {
        previousVersion: { select: { versionNumber: true } },
        currentVersion: { select: { versionNumber: true } },
      },
    });

    const scopeRows = buildScopeChangeRows({
      projectId: params.projectId,
      comparisonId: created.id,
      previousVersionId: prevVersion.id,
      currentVersionId: currVersion.id,
      previousVersionNumber: prevVersion.versionNumber,
      currentVersionNumber: currVersion.versionNumber,
      result,
    });

    if (scopeRows.length > 0) {
      await tx.scopeChange.createMany({ data: scopeRows });
    }

    const scopeChanges = await tx.scopeChange.findMany({
      where: { comparisonId: created.id },
      orderBy: { createdAt: "asc" },
    });

    return {
      ...mapVersionComparison(created),
      scopeChanges: scopeChanges.map(mapScopeChange),
    };
  });

  return {
    comparison: persisted,
    briefDiff,
  };
}

export async function listScopeChangesForOwner(
  params: { projectId: string; userId: string; comparisonId?: string },
  db: PrismaClient = getDb()
): Promise<ScopeChangeDTO[]> {
  await assertProjectOwnership(params.projectId, params.userId, db);

  const rows = await db.scopeChange.findMany({
    where: {
      projectId: params.projectId,
      ...(params.comparisonId ? { comparisonId: params.comparisonId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  return rows.map(mapScopeChange);
}

export async function updateScopeChangeReviewStatus(
  params: {
    projectId: string;
    userId: string;
    scopeChangeId: string;
    reviewStatus: ScopeReviewStatus;
  },
  db: PrismaClient = getDb()
): Promise<ScopeChangeDTO> {
  await assertProjectOwnership(params.projectId, params.userId, db);

  const existing = await db.scopeChange.findFirst({
    where: { id: params.scopeChangeId, projectId: params.projectId },
  });
  if (!existing) {
    throw new ProjectNotFoundError("Scope change record not found.");
  }

  const updated = await db.scopeChange.update({
    where: { id: existing.id },
    data: { reviewStatus: params.reviewStatus },
  });

  return mapScopeChange(updated);
}

export async function listAndCompareBriefVersions(
  params: {
    projectId: string;
    userId: string;
    fromBriefVersionId?: string;
    toBriefVersionId?: string;
  },
  db: PrismaClient = getDb()
): Promise<{
  briefVersions: BriefVersionDTO[];
  diff: BriefDiffDTO | null;
}> {
  await assertProjectOwnership(params.projectId, params.userId, db);
  await ensureInitialVersionsForProject(params.projectId, db);

  const rows = await db.briefVersion.findMany({
    where: { projectId: params.projectId },
    orderBy: { versionNumber: "desc" },
    include: { requestVersion: { select: { versionNumber: true } } },
  });
  const briefVersions = rows.map(mapBriefVersion);

  let diff: BriefDiffDTO | null = null;
  if (params.fromBriefVersionId && params.toBriefVersionId) {
    const prev = briefVersions.find((b) => b.id === params.fromBriefVersionId);
    const curr = briefVersions.find((b) => b.id === params.toBriefVersionId);
    if (!prev || !curr) {
      throw new ProjectNotFoundError("Selected brief version was not found.");
    }
    diff = computeBriefDiff({
      previousBriefVersionId: prev.id,
      currentBriefVersionId: curr.id,
      previousVersionNumber: prev.versionNumber,
      currentVersionNumber: curr.versionNumber,
      previousBrief: prev.briefData,
      currentBrief: curr.briefData,
    });
  }

  return { briefVersions, diff };
}

export async function createManualBriefVersion(
  params: {
    projectId: string;
    userId: string;
    requestVersionId: string;
    brief: ProjectBrief;
    changeNote?: string;
  },
  db: PrismaClient = getDb()
): Promise<BriefVersionDTO> {
  await assertProjectOwnership(params.projectId, params.userId, db);

  const reqVersion = await db.requestVersion.findFirst({
    where: { id: params.requestVersionId, projectId: params.projectId },
  });
  if (!reqVersion) {
    throw new ProjectNotFoundError("Request version not found.");
  }

  const created = await db.$transaction(async (tx) => {
    const latest = await tx.briefVersion.findFirst({
      where: { projectId: params.projectId },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });
    const nextNumber = (latest?.versionNumber ?? 0) + 1;

    return tx.briefVersion.create({
      data: {
        projectId: params.projectId,
        requestVersionId: reqVersion.id,
        analysisId: reqVersion.analysisId,
        versionNumber: nextNumber,
        briefData: params.brief as unknown as Prisma.InputJsonValue,
        changeNote:
          params.changeNote?.trim() ||
          `Updated brief snapshot (v${nextNumber})`,
        createdByUserId: params.userId,
      },
      include: { requestVersion: { select: { versionNumber: true } } },
    });
  });

  return mapBriefVersion(created);
}
