import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { detectClientRequestLanguage } from "@/lib/intelligence/language";
import type { z } from "zod";
import type { GuestProjectMigrationSchema } from "@/lib/validators/auth.schema";

export type GuestProjectMigrationInput = z.infer<
  typeof GuestProjectMigrationSchema
>;

export interface MigratedProjectOutcome {
  sourceId: string;
  projectId: string;
  name: string;
  status: "imported" | "skipped_duplicate";
}

export interface FailedMigrationOutcome {
  sourceId: string;
  name: string;
  reason: string;
}

export interface MigrationSummaryResult {
  importedCount: number;
  skippedDuplicateCount: number;
  failedCount: number;
  imported: MigratedProjectOutcome[];
  failed: FailedMigrationOutcome[];
}

function parseSafeDate(value: string | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

/**
 * Imports localStorage guest projects into the authenticated user's database account.
 * Each project is processed inside an atomic transaction and deduplicated via
 * (userId, migrationSourceId) so retries are strictly idempotent.
 */
export async function migrateGuestProjectsForUser(
  params: {
    userId: string;
    projects: GuestProjectMigrationInput[];
  },
  db: PrismaClient = getDb()
): Promise<MigrationSummaryResult> {
  const imported: MigratedProjectOutcome[] = [];
  const failed: FailedMigrationOutcome[] = [];

  for (const guestProject of params.projects) {
    try {
      const outcome = await db.$transaction(async (tx) => {
        const alreadyMigrated = await tx.project.findFirst({
          where: {
            userId: params.userId,
            migrationSourceId: guestProject.id,
          },
          select: { id: true, name: true },
        });

        if (alreadyMigrated) {
          return {
            sourceId: guestProject.id,
            projectId: alreadyMigrated.id,
            name: alreadyMigrated.name,
            status: "skipped_duplicate" as const,
          };
        }

        // Preserve original ID if valid and unused in DB
        const idConflict = await tx.project.findUnique({
          where: { id: guestProject.id },
          select: { id: true },
        });
        const useOriginalId =
          !idConflict &&
          guestProject.id.length >= 6 &&
          guestProject.id.length <= 64 &&
          /^[A-Za-z0-9_-]+$/.test(guestProject.id);

        const now = new Date();
        const createdAt = parseSafeDate(guestProject.createdAt, now);
        const updatedAt = parseSafeDate(guestProject.updatedAt, createdAt);

        const createdProject = await tx.project.create({
          data: {
            ...(useOriginalId ? { id: guestProject.id } : {}),
            userId: params.userId,
            name: guestProject.name,
            originalRequest: guestProject.originalRequest,
            migrationSourceId: guestProject.id,
            migratedAt: now,
            createdAt,
            updatedAt,
          },
        });

        const sortedAnalyses = [...guestProject.analyses].sort(
          (a, b) => a.version - b.version
        );
        const lang = detectClientRequestLanguage(guestProject.originalRequest);

        for (let idx = 0; idx < sortedAnalyses.length; idx += 1) {
          const a = sortedAnalyses[idx];
          const analysisDate = parseSafeDate(a.createdAt, createdAt);

          const createdAnalysis = await tx.analysis.create({
            data: {
              projectId: createdProject.id,
              version: a.version,
              projectOverview: a.projectOverview,
              findings: a.findings as unknown as Prisma.InputJsonValue,
              questions: a.questions as unknown as Prisma.InputJsonValue,
              brief: a.brief as unknown as Prisma.InputJsonValue,
              ...(a.verificationSummary
                ? {
                    verificationSummary:
                      a.verificationSummary as unknown as Prisma.InputJsonValue,
                  }
                : {}),
              modelUsed: a.modelUsed ?? null,
              createdAt: analysisDate,
            },
          });

          const reqVersion = await tx.requestVersion.create({
            data: {
              projectId: createdProject.id,
              analysisId: createdAnalysis.id,
              versionNumber: a.version,
              requestText: guestProject.originalRequest,
              projectOverview: a.projectOverview,
              structuredRequirements:
                a.findings as unknown as Prisma.InputJsonValue,
              submittedByUserId: params.userId,
              createdAt: analysisDate,
            },
          });

          await tx.briefVersion.create({
            data: {
              projectId: createdProject.id,
              requestVersionId: reqVersion.id,
              analysisId: createdAnalysis.id,
              versionNumber: idx + 1,
              briefData: a.brief as unknown as Prisma.InputJsonValue,
              changeNote: `Migrated from guest project (v${a.version})`,
              createdByUserId: params.userId,
              createdAt: analysisDate,
            },
          });

          await tx.languageAnalysis.create({
            data: {
              projectId: createdProject.id,
              analysisId: createdAnalysis.id,
              detectedLanguage: lang.detectedLanguage,
              primaryLanguage: lang.primaryLanguage,
              secondaryLanguage: lang.secondaryLanguage,
              isMixedLanguage: lang.isMixedLanguage,
              supported: lang.supported,
              confidence: lang.confidence,
              analysisStatus: lang.analysisStatus,
              warningMessage: lang.warningMessage,
            },
          });
        }

        if (guestProject.checklistItems.length > 0) {
          await tx.checklistItem.createMany({
            data: guestProject.checklistItems.map((item) => ({
              projectId: createdProject.id,
              title: item.title,
              description: item.description ?? "",
              completed: Boolean(item.completed),
              sourceFindingId: item.sourceFindingId ?? null,
              createdAt: parseSafeDate(item.createdAt, createdAt),
              updatedAt: parseSafeDate(item.updatedAt, updatedAt),
            })),
          });
        }

        return {
          sourceId: guestProject.id,
          projectId: createdProject.id,
          name: createdProject.name,
          status: "imported" as const,
        };
      });

      imported.push(outcome);
    } catch (err) {
      failed.push({
        sourceId: guestProject.id,
        name: guestProject.name,
        reason:
          err instanceof Error
            ? err.message
            : "Database error while migrating project.",
      });
    }
  }

  return {
    importedCount: imported.filter((i) => i.status === "imported").length,
    skippedDuplicateCount: imported.filter(
      (i) => i.status === "skipped_duplicate"
    ).length,
    failedCount: failed.length,
    imported,
    failed,
  };
}

export async function getMigratedSourceIdsForUser(
  userId: string,
  db: PrismaClient = getDb()
): Promise<string[]> {
  const rows = await db.project.findMany({
    where: {
      userId,
      migrationSourceId: { not: null },
    },
    select: { migrationSourceId: true },
  });
  return rows
    .map((r) => r.migrationSourceId)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
}
