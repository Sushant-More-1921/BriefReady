import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  getDb,
  ProjectForbiddenError,
  ProjectNotFoundError,
  withDbRetry,
} from "@/lib/db";
import type {
  ClarificationQuestion,
  ProjectBrief,
  ValidatedAnalysisResult,
  VerificationSummary,
  VerifiedFinding,
} from "@/types/analysis";
import type {
  AnalysisDTO,
  ChecklistItemDTO,
  ProjectDetailDTO,
  ProjectSummaryDTO,
} from "@/types/project";

function mapAnalysisRecord(record: {
  id: string;
  projectId: string;
  version: number;
  projectOverview: string;
  findings: unknown;
  questions: unknown;
  brief: unknown;
  verificationSummary: unknown;
  modelUsed: string | null;
  createdAt: Date;
}): AnalysisDTO {
  return {
    id: record.id,
    projectId: record.projectId,
    version: record.version,
    projectOverview: record.projectOverview,
    findings: (record.findings as VerifiedFinding[]) ?? [],
    questions: (record.questions as ClarificationQuestion[]) ?? [],
    brief: record.brief as ProjectBrief,
    verificationSummary:
      (record.verificationSummary as VerificationSummary | null) ?? undefined,
    modelUsed: record.modelUsed ?? undefined,
    createdAt: record.createdAt.toISOString(),
  };
}

function mapChecklistRecord(record: {
  id: string;
  projectId: string;
  title: string;
  description: string;
  completed: boolean;
  sourceFindingId: string | null;
  createdAt: Date;
  updatedAt: Date;
}): ChecklistItemDTO {
  return {
    id: record.id,
    projectId: record.projectId,
    title: record.title,
    description: record.description,
    completed: record.completed,
    sourceFindingId: record.sourceFindingId,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function findOrCreateWorkspaceUser(
  options: { userId?: string; email?: string },
  db: PrismaClient = getDb()
): Promise<{ id: string; email: string }> {
  if (options.userId) {
    const existingById = await db.user.findUnique({
      where: { id: options.userId },
      select: { id: true, email: true },
    });
    if (existingById) return existingById;
  }

  const normalizedEmail = options.email?.trim().toLowerCase();
  if (normalizedEmail) {
    const user = await db.user.upsert({
      where: { email: normalizedEmail },
      update: {},
      create: { email: normalizedEmail },
      select: { id: true, email: true },
    });
    return user;
  }

  const guestEmail = `workspace-${randomUUID()}@local.briefready`;
  return db.user.create({
    data: { email: guestEmail },
    select: { id: true, email: true },
  });
}

export function buildProjectSummaryFromRecord(project: {
  id: string;
  name: string;
  originalRequest: string;
  createdAt: Date;
  updatedAt: Date;
  analyses: Array<{
    version: number;
    findings?: unknown;
    questions: unknown;
    verificationSummary?: unknown;
  }>;
  checklistItems: Array<{ completed: boolean }>;
}): ProjectSummaryDTO {
  const latest = project.analyses[0];
  const questionsCount = Array.isArray(latest?.questions)
    ? latest.questions.length
    : 0;

  let confirmed = 0;
  let unclear = 0;
  let missing = 0;
  let flagged = 0;

  const summary = latest?.verificationSummary as
    | Partial<VerificationSummary>
    | null
    | undefined;
  if (
    summary &&
    typeof summary.confirmedCount === "number" &&
    typeof summary.unclearCount === "number" &&
    typeof summary.missingCount === "number"
  ) {
    confirmed = summary.confirmedCount;
    unclear = summary.unclearCount;
    missing = summary.missingCount;
    flagged = typeof summary.flaggedCount === "number" ? summary.flaggedCount : 0;
  } else {
    const findings =
      (latest?.findings as unknown as VerifiedFinding[] | undefined) ?? [];
    for (const f of findings) {
      if (f.status === "confirmed") confirmed += 1;
      else if (f.status === "unclear") unclear += 1;
      else missing += 1;
      if (f.verification?.status === "flagged") flagged += 1;
    }
  }

  const checklistTotal = project.checklistItems.length;
  const checklistCompleted = project.checklistItems.filter(
    (i) => i.completed
  ).length;

  return {
    id: project.id,
    name: project.name,
    originalRequest: project.originalRequest,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
    latestAnalysisVersion: latest?.version ?? null,
    counts: {
      confirmed,
      unclear,
      missing,
      flagged,
      questions: questionsCount,
      checklistTotal,
      checklistCompleted,
    },
  };
}

export async function listProjectsForUser(
  userId: string,
  db?: PrismaClient
): Promise<ProjectSummaryDTO[]> {
  const run = async () => {
    const client = db ?? getDb();
    return client.project.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      include: {
        analyses: {
          orderBy: { version: "desc" },
          take: 1,
          select: {
            version: true,
            findings: true,
            questions: true,
            verificationSummary: true,
          },
        },
        checklistItems: {
          select: { completed: true },
        },
      },
    });
  };
  const projects = db ? await run() : await withDbRetry(run);

  return projects.map(buildProjectSummaryFromRecord);
}

function runWithDb<T>(
  db: PrismaClient | undefined,
  fn: (client: PrismaClient) => Promise<T>
): Promise<T> {
  return db ? fn(db) : withDbRetry(() => fn(getDb()));
}

export async function createProjectWithAnalysis(
  params: {
    userId: string;
    name: string;
    originalRequest: string;
    analysis: ValidatedAnalysisResult | null;
  },
  db?: PrismaClient
): Promise<ProjectDetailDTO> {
  const created = await runWithDb(db, (client) =>
    client.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        userId: params.userId,
        name: params.name,
        originalRequest: params.originalRequest,
      },
    });

    if (params.analysis) {
      await tx.analysis.create({
        data: {
          projectId: project.id,
          version: 1,
          projectOverview: params.analysis.projectOverview,
          findings: params.analysis.findings as unknown as Prisma.InputJsonValue,
          questions:
            params.analysis.questions as unknown as Prisma.InputJsonValue,
          brief: params.analysis.brief as unknown as Prisma.InputJsonValue,
          verificationSummary:
            params.analysis
              .verificationSummary as unknown as Prisma.InputJsonValue,
          modelUsed: params.analysis.modelUsed,
        },
      });

      if (params.analysis.checklistDraft.length > 0) {
        await tx.checklistItem.createMany({
          data: params.analysis.checklistDraft.map((item) => ({
            projectId: project.id,
            title: item.title,
            description: item.description,
            completed: false,
            sourceFindingId: item.sourceFindingId,
          })),
        });
      }
    }

    return tx.project.findUniqueOrThrow({
      where: { id: project.id },
      include: {
        analyses: { orderBy: { version: "desc" } },
        checklistItems: { orderBy: { createdAt: "asc" } },
      },
    });
    })
  );

  const analyses = created.analyses.map(mapAnalysisRecord);
  return {
    id: created.id,
    userId: created.userId,
    name: created.name,
    originalRequest: created.originalRequest,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
    analyses,
    latestAnalysis: analyses[0] ?? null,
    checklistItems: created.checklistItems.map(mapChecklistRecord),
  };
}

export async function getAuthorizedProject(
  projectId: string,
  userId: string,
  db?: PrismaClient
): Promise<ProjectDetailDTO> {
  const run = async () => {
    const client = db ?? getDb();
    return client.project.findUnique({
      where: { id: projectId },
      include: {
        analyses: { orderBy: { version: "desc" } },
        checklistItems: { orderBy: { createdAt: "asc" } },
      },
    });
  };
  const project = db ? await run() : await withDbRetry(run);

  if (!project) {
    throw new ProjectNotFoundError();
  }
  if (project.userId !== userId) {
    throw new ProjectForbiddenError();
  }

  const analyses = project.analyses.map(mapAnalysisRecord);
  return {
    id: project.id,
    userId: project.userId,
    name: project.name,
    originalRequest: project.originalRequest,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
    analyses,
    latestAnalysis: analyses[0] ?? null,
    checklistItems: project.checklistItems.map(mapChecklistRecord),
  };
}

async function assertProjectOwnership(
  projectId: string,
  userId: string,
  db: PrismaClient
) {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true, userId: true, name: true, originalRequest: true },
  });
  if (!project) throw new ProjectNotFoundError();
  if (project.userId !== userId) throw new ProjectForbiddenError();
  return project;
}

export async function updateAuthorizedProject(
  projectId: string,
  userId: string,
  data: { name?: string; originalRequest?: string },
  db?: PrismaClient
): Promise<ProjectDetailDTO> {
  await runWithDb(db, async (client) => {
    await assertProjectOwnership(projectId, userId, client);

    await client.project.update({
      where: { id: projectId },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.originalRequest !== undefined
          ? { originalRequest: data.originalRequest }
          : {}),
      },
    });
  });

  return getAuthorizedProject(projectId, userId, db);
}

export async function deleteAuthorizedProject(
  projectId: string,
  userId: string,
  db?: PrismaClient
): Promise<void> {
  await runWithDb(db, async (client) => {
    await assertProjectOwnership(projectId, userId, client);
    await client.project.delete({ where: { id: projectId } });
  });
}

export async function saveAuthorizedBrief(
  projectId: string,
  userId: string,
  brief: ProjectBrief,
  db?: PrismaClient
): Promise<AnalysisDTO> {
  const updated = await runWithDb(db, async (client) => {
    await assertProjectOwnership(projectId, userId, client);

    const latest = await client.analysis.findFirst({
      where: { projectId },
      orderBy: { version: "desc" },
    });

    if (!latest) {
      throw new ProjectNotFoundError(
        "No analysis exists for this project yet. Run an analysis before editing the brief."
      );
    }

    return client.$transaction(async (tx) => {
      const analysis = await tx.analysis.update({
        where: { id: latest.id },
        data: {
          brief: brief as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.project.update({
        where: { id: projectId },
        data: { updatedAt: new Date() },
      });
      return analysis;
    });
  });

  return mapAnalysisRecord(updated);
}

export type ChecklistPatchInput =
  | { action: "add"; title: string; description?: string }
  | {
      action: "update";
      itemId: string;
      title?: string;
      description?: string;
      completed?: boolean;
    }
  | { action: "delete"; itemId: string }
  | {
      action: "replace_all";
      items: Array<{
        title: string;
        description?: string;
        completed: boolean;
        sourceFindingId?: string | null;
      }>;
    };

export async function patchAuthorizedChecklist(
  projectId: string,
  userId: string,
  patch: ChecklistPatchInput,
  db?: PrismaClient
): Promise<ChecklistItemDTO[]> {
  const items = await runWithDb(db, async (client) => {
    await assertProjectOwnership(projectId, userId, client);

    await client.$transaction(async (tx) => {
      if (patch.action === "add") {
        await tx.checklistItem.create({
          data: {
            projectId,
            title: patch.title,
            description: patch.description ?? "",
            completed: false,
            sourceFindingId: null,
          },
        });
      } else if (patch.action === "update") {
        const existing = await tx.checklistItem.findFirst({
          where: { id: patch.itemId, projectId },
        });
        if (!existing) {
          throw new ProjectNotFoundError("Checklist item not found.");
        }
        await tx.checklistItem.update({
          where: { id: patch.itemId },
          data: {
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.description !== undefined
              ? { description: patch.description }
              : {}),
            ...(patch.completed !== undefined
              ? { completed: patch.completed }
              : {}),
          },
        });
      } else if (patch.action === "delete") {
        const existing = await tx.checklistItem.findFirst({
          where: { id: patch.itemId, projectId },
        });
        if (!existing) {
          throw new ProjectNotFoundError("Checklist item not found.");
        }
        await tx.checklistItem.delete({
          where: { id: patch.itemId },
        });
      } else if (patch.action === "replace_all") {
        await tx.checklistItem.deleteMany({ where: { projectId } });
        if (patch.items.length > 0) {
          await tx.checklistItem.createMany({
            data: patch.items.map((item) => ({
              projectId,
              title: item.title,
              description: item.description ?? "",
              completed: item.completed,
              sourceFindingId: item.sourceFindingId ?? null,
            })),
          });
        }
      }

      await tx.project.update({
        where: { id: projectId },
        data: { updatedAt: new Date() },
      });
    });

    return client.checklistItem.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
    });
  });
  return items.map(mapChecklistRecord);
}

export async function addAuthorizedAnalysisVersion(
  params: {
    projectId: string;
    userId: string;
    analysis: ValidatedAnalysisResult;
    updatedOriginalRequest?: string;
    updatedName?: string;
  },
  db?: PrismaClient
): Promise<ProjectDetailDTO> {
  await runWithDb(db, async (client) => {
    await assertProjectOwnership(params.projectId, params.userId, client);

    await client.$transaction(async (tx) => {
      const latest = await tx.analysis.findFirst({
        where: { projectId: params.projectId },
        orderBy: { version: "desc" },
        select: { version: true },
      });

      const nextVersion = (latest?.version ?? 0) + 1;

      await tx.project.update({
        where: { id: params.projectId },
        data: {
          ...(params.updatedName !== undefined
            ? { name: params.updatedName }
            : {}),
          ...(params.updatedOriginalRequest !== undefined
            ? { originalRequest: params.updatedOriginalRequest }
            : {}),
          updatedAt: new Date(),
        },
      });

      await tx.analysis.create({
        data: {
          projectId: params.projectId,
          version: nextVersion,
          projectOverview: params.analysis.projectOverview,
          findings: params.analysis.findings as unknown as Prisma.InputJsonValue,
          questions:
            params.analysis.questions as unknown as Prisma.InputJsonValue,
          brief: params.analysis.brief as unknown as Prisma.InputJsonValue,
          verificationSummary:
            params.analysis
              .verificationSummary as unknown as Prisma.InputJsonValue,
          modelUsed: params.analysis.modelUsed,
        },
      });

      const existingItems = await tx.checklistItem.findMany({
        where: { projectId: params.projectId },
        select: { title: true },
      });
      const existingTitles = new Set(
        existingItems.map((i) => i.title.trim().toLowerCase())
      );
      const newItems = params.analysis.checklistDraft.filter(
        (item) => !existingTitles.has(item.title.trim().toLowerCase())
      );

      if (newItems.length > 0) {
        await tx.checklistItem.createMany({
          data: newItems.map((item) => ({
            projectId: params.projectId,
            title: item.title,
            description: item.description,
            completed: false,
            sourceFindingId: item.sourceFindingId,
          })),
        });
      }
    }, { maxWait: 10000, timeout: 25000 });
  });

  return getAuthorizedProject(params.projectId, params.userId, db);
}
