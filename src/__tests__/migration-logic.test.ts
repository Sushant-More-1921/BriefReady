import { describe, expect, it } from "vitest";
import { migrateGuestProjectsForUser } from "@/lib/auth/migration";

describe("Module 4: Idempotent Guest Migration Logic (Stateful DB)", () => {
  it("imports multiple projects, prevents duplicate imports, isolates users, and handles partial failures", async () => {
    const projectsTable: Array<Record<string, unknown>> = [];
    const analysesTable: Array<Record<string, unknown>> = [];
    const reqVersionsTable: Array<Record<string, unknown>> = [];
    const briefVersionsTable: Array<Record<string, unknown>> = [];
    const langTable: Array<Record<string, unknown>> = [];
    const checklistTable: Array<Record<string, unknown>> = [];
    let seq = 1;

    const fakeDb = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          project: {
            findFirst: async ({
              where,
            }: {
              where: { userId: string; migrationSourceId: string };
            }) =>
              projectsTable.find(
                (p) =>
                  p.userId === where.userId &&
                  p.migrationSourceId === where.migrationSourceId
              ) ?? null,
            findUnique: async ({ where }: { where: { id: string } }) =>
              projectsTable.find((p) => p.id === where.id) ?? null,
            create: async ({ data }: { data: Record<string, unknown> }) => {
              if (data.name === "FAIL_ME") {
                throw new Error("Simulated DB failure");
              }
              const row = { id: data.id ?? `proj_${seq++}`, ...data };
              projectsTable.push(row);
              return row;
            },
          },
          analysis: {
            create: async ({ data }: { data: Record<string, unknown> }) => {
              const row = { id: `ana_${seq++}`, ...data };
              analysesTable.push(row);
              return row;
            },
          },
          requestVersion: {
            create: async ({ data }: { data: Record<string, unknown> }) => {
              const row = { id: `rv_${seq++}`, ...data };
              reqVersionsTable.push(row);
              return row;
            },
          },
          briefVersion: {
            create: async ({ data }: { data: Record<string, unknown> }) => {
              const row = { id: `bv_${seq++}`, ...data };
              briefVersionsTable.push(row);
              return row;
            },
          },
          languageAnalysis: {
            create: async ({ data }: { data: Record<string, unknown> }) => {
              const row = { id: `la_${seq++}`, ...data };
              langTable.push(row);
              return row;
            },
          },
          checklistItem: {
            createMany: async ({
              data,
            }: {
              data: Array<Record<string, unknown>>;
            }) => {
              checklistTable.push(...data);
              return { count: data.length };
            },
          },
        };
        return fn(tx);
      },
    } as unknown as Parameters<typeof migrateGuestProjectsForUser>[1];

    const makeGuestInput = (id: string, name: string) => ({
      id,
      name,
      originalRequest: "Build a website with product pages and contact form.",
      analyses: [
        {
          version: 1,
          projectOverview: "Website with product pages.",
          findings: [],
          questions: [],
          brief: {
            projectName: name,
            projectOverview: "Website with product pages.",
            objectives: ["Launch site"],
            confirmedScope: ["Product pages"],
            deliverables: ["Product pages"],
            technicalRequirements: ["To be confirmed"],
            timeline: "To be confirmed",
            budget: "To be confirmed",
            responsibilities: ["To be confirmed"],
            dependencies: ["To be confirmed"],
            acceptanceCriteria: ["To be confirmed"],
            unresolvedDecisions: ["Timeline"],
            disclaimer: "Disclaimer",
          },
        },
      ],
      checklistItems: [
        {
          title: "Product pages",
          description: "Build pages",
          completed: true,
          sourceFindingId: "f-1",
        },
      ],
    });

    const batch1 = await migrateGuestProjectsForUser(
      {
        userId: "user-a",
        projects: [
          makeGuestInput("guest_1", "Site One"),
          makeGuestInput("guest_2", "Site Two"),
          makeGuestInput("guest_3", "FAIL_ME"),
        ],
      },
      fakeDb
    );

    expect(batch1.importedCount).toBe(2);
    expect(batch1.failedCount).toBe(1);
    expect(batch1.failed[0].sourceId).toBe("guest_3");
    expect(projectsTable.filter((p) => p.userId === "user-a")).toHaveLength(2);
    expect(analysesTable).toHaveLength(2);
    expect(reqVersionsTable).toHaveLength(2);
    expect(briefVersionsTable).toHaveLength(2);
    expect(langTable).toHaveLength(2);
    expect(checklistTable).toHaveLength(2);

    // Retry batch for User A -> guest_1 & guest_2 skipped as duplicates!
    const retryBatch = await migrateGuestProjectsForUser(
      {
        userId: "user-a",
        projects: [
          makeGuestInput("guest_1", "Site One"),
          makeGuestInput("guest_2", "Site Two"),
          makeGuestInput("guest_3", "Site Three"),
        ],
      },
      fakeDb
    );
    expect(retryBatch.importedCount).toBe(1);
    expect(retryBatch.skippedDuplicateCount).toBe(2);
    expect(retryBatch.failedCount).toBe(0);
    expect(projectsTable.filter((p) => p.userId === "user-a")).toHaveLength(3);

    // User B importing same guest_1 gets isolated project owned by user-b
    const userBBatch = await migrateGuestProjectsForUser(
      {
        userId: "user-b",
        projects: [makeGuestInput("guest_1", "Site One")],
      },
      fakeDb
    );
    expect(userBBatch.importedCount).toBe(1);
    expect(projectsTable.filter((p) => p.userId === "user-b")).toHaveLength(1);
    expect(projectsTable.filter((p) => p.userId === "user-a")).toHaveLength(3);
  });
});
