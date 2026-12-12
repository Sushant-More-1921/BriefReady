import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { getDb, ProjectForbiddenError, withDbRetry } from "@/lib/db";
import { buildProjectSummaryFromRecord } from "@/lib/projects/repository";
import type { SessionPayload } from "@/lib/security/session";
import type { ProjectDetailDTO, ProjectSummaryDTO } from "@/types/project";
import { DEMO_PROJECT_SEED } from "./showcase";

const DEMO_EMAIL_SUFFIX = "@demo.briefready.local";

export function isDemoEmail(email: string | undefined | null): boolean {
  return Boolean(email && email.toLowerCase().endsWith(DEMO_EMAIL_SUFFIX));
}

function buildUnanalyzedDemoDtos(
  userId: string,
  project: {
    id: string;
    name: string;
    originalRequest: string;
    createdAt: Date;
    updatedAt: Date;
  }
): { summary: ProjectSummaryDTO; detail: ProjectDetailDTO } {
  const createdAt = project.createdAt.toISOString();
  const updatedAt = project.updatedAt.toISOString();
  return {
    summary: {
      id: project.id,
      name: project.name,
      originalRequest: project.originalRequest,
      createdAt,
      updatedAt,
      latestAnalysisVersion: null,
      counts: {
        confirmed: 0,
        unclear: 0,
        missing: 0,
        flagged: 0,
        questions: 0,
        checklistTotal: 0,
        checklistCompleted: 0,
      },
    },
    detail: {
      id: project.id,
      userId,
      name: project.name,
      originalRequest: project.originalRequest,
      createdAt,
      updatedAt,
      analyses: [],
      latestAnalysis: null,
      checklistItems: [],
    },
  };
}

/**
 * Seeds the single fresh Demo Project containing ONLY its name and original
 * client request (no pre-generated analysis, brief, questions, checklist, or predictions).
 */
async function seedInitialDemoProject(
  client: PrismaClient,
  userId: string
): Promise<{ summary: ProjectSummaryDTO; detail: ProjectDetailDTO }> {
  const project = await client.project.create({
    data: {
      userId,
      name: DEMO_PROJECT_SEED.name,
      originalRequest: DEMO_PROJECT_SEED.originalRequest,
    },
    select: {
      id: true,
      name: true,
      originalRequest: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  return buildUnanalyzedDemoDtos(userId, project);
}

export interface DemoWorkspaceUser {
  id: string;
  email: string;
  name: string;
  projectId?: string;
  projects: ProjectSummaryDTO[];
  initialProject?: ProjectDetailDTO | null;
}

/**
 * Returns an existing isolated Demo Mode user session if active, or creates a fresh
 * per-visitor ephemeral demo user and single unanalyzed demo project in one DB round-trip.
 */
export async function ensureDemoWorkspaceSession(
  existingSession: SessionPayload | null,
  db?: PrismaClient
): Promise<DemoWorkspaceUser> {
  const run = async (): Promise<DemoWorkspaceUser> => {
    const client = db ?? getDb();

    if (
      existingSession &&
      existingSession.authMode === "demo" &&
      existingSession.userId &&
      isDemoEmail(existingSession.email)
    ) {
      const existingUser = await client.user.findUnique({
        where: { id: existingSession.userId },
        select: {
          id: true,
          email: true,
          name: true,
          supabaseUserId: true,
          projects: {
            orderBy: { updatedAt: "desc" },
            select: {
              id: true,
              name: true,
              originalRequest: true,
              createdAt: true,
              updatedAt: true,
              analyses: {
                orderBy: { version: "desc" },
                take: 1,
                select: {
                  version: true,
                  findings: true,
                  questions: true,
                  verificationSummary: true,
                  modelUsed: true,
                },
              },
              checklistItems: {
                select: { completed: true },
              },
            },
          },
        },
      });
      if (
        existingUser &&
        !existingUser.supabaseUserId &&
        isDemoEmail(existingUser.email)
      ) {
        const hasLegacyPreseededShowcase = existingUser.projects.some(
          (p) => p.analyses[0]?.modelUsed === "showcase-verified"
        );
        if (hasLegacyPreseededShowcase || existingUser.projects.length === 0) {
          if (hasLegacyPreseededShowcase) {
            await client.project.deleteMany({
              where: { userId: existingUser.id },
            });
          }
          const seeded = await seedInitialDemoProject(client, existingUser.id);
          return {
            id: existingUser.id,
            email: existingUser.email,
            name: existingUser.name,
            projectId: seeded.summary.id,
            projects: [seeded.summary],
            initialProject: seeded.detail,
          };
        }

        const summaries = existingUser.projects.map(buildProjectSummaryFromRecord);
        const first = existingUser.projects[0];
        return {
          id: existingUser.id,
          email: existingUser.email,
          name: existingUser.name,
          projectId: first?.id,
          projects: summaries,
          initialProject:
            first && first.analyses.length === 0 && first.checklistItems.length === 0
              ? buildUnanalyzedDemoDtos(existingUser.id, first).detail
              : null,
        };
      }
    }

    const demoEmail = `demo_${randomUUID()}${DEMO_EMAIL_SUFFIX}`;
    const created = await client.user.create({
      data: {
        email: demoEmail,
        name: "Demo Account",
        projects: {
          create: {
            name: DEMO_PROJECT_SEED.name,
            originalRequest: DEMO_PROJECT_SEED.originalRequest,
          },
        },
      },
      select: {
        id: true,
        email: true,
        name: true,
        projects: {
          select: {
            id: true,
            name: true,
            originalRequest: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });
    const project = created.projects[0];
    const dtos = buildUnanalyzedDemoDtos(created.id, project);
    return {
      id: created.id,
      email: created.email,
      name: created.name,
      projectId: project.id,
      projects: [dtos.summary],
      initialProject: dtos.detail,
    };
  };

  return db ? run() : withDbRetry(run);
}

/**
 * Resets a demo visitor's workspace back to the single unanalyzed demo project.
 * Strictly guarded so it can never touch real registered user accounts.
 */
export async function resetDemoWorkspace(
  demoUserId: string,
  db?: PrismaClient
): Promise<DemoWorkspaceUser> {
  const run = async (): Promise<DemoWorkspaceUser> => {
    const client = db ?? getDb();
    const user = await client.user.findUnique({
      where: { id: demoUserId },
      select: { id: true, email: true, name: true, supabaseUserId: true },
    });

    if (!user || user.supabaseUserId || !isDemoEmail(user.email)) {
      throw new ProjectForbiddenError(
        "Demo reset is only permitted inside an active Demo Mode session."
      );
    }

    await client.project.deleteMany({ where: { userId: user.id } });
    const seeded = await seedInitialDemoProject(client, user.id);

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      projectId: seeded.summary.id,
      projects: [seeded.summary],
      initialProject: seeded.detail,
    };
  };

  return db ? run() : withDbRetry(run);
}
