import type { ChecklistPatchInput } from "@/lib/projects/repository";
import type { ProjectBrief, ValidatedAnalysisResult } from "@/types/analysis";
import type {
  AnalysisDTO,
  ChecklistItemDTO,
  ProjectDetailDTO,
  ProjectSummaryDTO,
} from "@/types/project";

export const GUEST_PROJECTS_STORAGE_KEY = "briefready_guest_projects";
export const AUTH_MODE_STORAGE_KEY = "briefready_auth_mode";
export const MIGRATED_IDS_STORAGE_KEY = "briefready_migrated_project_ids";

export type AppUsageMode = "guest" | "authenticated";

function createLocalId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getAppUsageMode(): AppUsageMode | null {
  if (typeof window === "undefined") return null;
  const val = window.localStorage.getItem(AUTH_MODE_STORAGE_KEY);
  return val === "guest" || val === "authenticated" ? val : null;
}

export function setAppUsageMode(mode: AppUsageMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTH_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota errors
  }
}

export function getGuestProjects(): ProjectDetailDTO[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(GUEST_PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is ProjectDetailDTO =>
        Boolean(p) &&
        typeof p.id === "string" &&
        typeof p.name === "string" &&
        typeof p.originalRequest === "string"
    );
  } catch {
    return [];
  }
}

function saveGuestProjects(projects: ProjectDetailDTO[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(GUEST_PROJECTS_STORAGE_KEY, JSON.stringify(projects));
}

export function getMigratedGuestProjectIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MIGRATED_IDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

export function getUnmigratedGuestProjects(): ProjectDetailDTO[] {
  const migratedSet = new Set(getMigratedGuestProjectIds());
  return getGuestProjects().filter((p) => !migratedSet.has(p.id));
}

export function markGuestProjectsAsMigrated(sourceIds: string[]): void {
  if (typeof window === "undefined" || sourceIds.length === 0) return;
  const existing = getMigratedGuestProjectIds();
  const merged = Array.from(new Set([...existing, ...sourceIds]));
  try {
    window.localStorage.setItem(
      MIGRATED_IDS_STORAGE_KEY,
      JSON.stringify(merged)
    );
  } catch {
    // Ignore storage errors
  }
}

export function getGuestProjectSummaries(): ProjectSummaryDTO[] {
  return getGuestProjects()
    .slice()
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    )
    .map((project) => {
      const latest = project.latestAnalysis ?? project.analyses[0] ?? null;
      const findings = latest?.findings ?? [];
      let confirmed = 0;
      let unclear = 0;
      let missing = 0;
      let flagged = 0;

      for (const f of findings) {
        if (f.status === "confirmed") confirmed += 1;
        else if (f.status === "unclear") unclear += 1;
        else missing += 1;
        if (f.verification?.status === "flagged") flagged += 1;
      }

      const checklistTotal = project.checklistItems?.length ?? 0;
      const checklistCompleted = (project.checklistItems ?? []).filter(
        (i) => i.completed
      ).length;

      return {
        id: project.id,
        name: project.name,
        originalRequest: project.originalRequest,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        latestAnalysisVersion: latest?.version ?? null,
        counts: {
          confirmed,
          unclear,
          missing,
          flagged,
          questions: latest?.questions?.length ?? 0,
          checklistTotal,
          checklistCompleted,
        },
      };
    });
}

export function getGuestProjectById(projectId: string): ProjectDetailDTO | null {
  return getGuestProjects().find((p) => p.id === projectId) ?? null;
}

export function createGuestProject(params: {
  name: string;
  originalRequest: string;
  analysis: ValidatedAnalysisResult | null;
}): ProjectDetailDTO {
  const now = new Date().toISOString();
  const projectId = createLocalId("guest");

  const analyses: AnalysisDTO[] = params.analysis
    ? [
        {
          id: createLocalId("ana"),
          projectId,
          version: 1,
          projectOverview: params.analysis.projectOverview,
          findings: params.analysis.findings,
          questions: params.analysis.questions,
          brief: params.analysis.brief,
          verificationSummary: params.analysis.verificationSummary,
          modelUsed: params.analysis.modelUsed,
          createdAt: now,
        },
      ]
    : [];

  const checklistItems: ChecklistItemDTO[] = params.analysis
    ? params.analysis.checklistDraft.map((item) => ({
        id: createLocalId("chk"),
        projectId,
        title: item.title,
        description: item.description,
        completed: false,
        sourceFindingId: item.sourceFindingId,
        createdAt: now,
        updatedAt: now,
      }))
    : [];

  const project: ProjectDetailDTO = {
    id: projectId,
    userId: "guest-local",
    name: params.name,
    originalRequest: params.originalRequest,
    createdAt: now,
    updatedAt: now,
    analyses,
    latestAnalysis: analyses[0] ?? null,
    checklistItems,
  };

  const existing = getGuestProjects();
  saveGuestProjects([project, ...existing]);
  return project;
}

export function updateGuestProject(
  projectId: string,
  data: { name?: string; originalRequest?: string }
): ProjectDetailDTO | null {
  const projects = getGuestProjects();
  const idx = projects.findIndex((p) => p.id === projectId);
  if (idx === -1) return null;

  const updated: ProjectDetailDTO = {
    ...projects[idx],
    ...(data.name !== undefined ? { name: data.name } : {}),
    ...(data.originalRequest !== undefined
      ? { originalRequest: data.originalRequest }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  projects[idx] = updated;
  saveGuestProjects(projects);
  return updated;
}

export function deleteGuestProject(projectId: string): boolean {
  const projects = getGuestProjects();
  const filtered = projects.filter((p) => p.id !== projectId);
  if (filtered.length === projects.length) return false;
  saveGuestProjects(filtered);
  return true;
}

export function saveGuestBrief(
  projectId: string,
  brief: ProjectBrief
): AnalysisDTO | null {
  const projects = getGuestProjects();
  const idx = projects.findIndex((p) => p.id === projectId);
  if (idx === -1) return null;

  const project = projects[idx];
  const latest = project.latestAnalysis ?? project.analyses[0];
  if (!latest) return null;

  const updatedAnalysis: AnalysisDTO = { ...latest, brief };
  const analyses = project.analyses.map((a) =>
    a.id === latest.id ? updatedAnalysis : a
  );
  projects[idx] = {
    ...project,
    analyses,
    latestAnalysis: updatedAnalysis,
    updatedAt: new Date().toISOString(),
  };
  saveGuestProjects(projects);
  return updatedAnalysis;
}

export function patchGuestChecklist(
  projectId: string,
  patch: ChecklistPatchInput
): ChecklistItemDTO[] | null {
  const projects = getGuestProjects();
  const idx = projects.findIndex((p) => p.id === projectId);
  if (idx === -1) return null;

  const project = projects[idx];
  const now = new Date().toISOString();
  let items = [...project.checklistItems];

  if (patch.action === "add") {
    items.push({
      id: createLocalId("chk"),
      projectId,
      title: patch.title,
      description: patch.description ?? "",
      completed: false,
      sourceFindingId: null,
      createdAt: now,
      updatedAt: now,
    });
  } else if (patch.action === "update") {
    items = items.map((item) =>
      item.id === patch.itemId
        ? {
            ...item,
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.description !== undefined
              ? { description: patch.description }
              : {}),
            ...(patch.completed !== undefined
              ? { completed: patch.completed }
              : {}),
            updatedAt: now,
          }
        : item
    );
  } else if (patch.action === "delete") {
    items = items.filter((item) => item.id !== patch.itemId);
  } else if (patch.action === "replace_all") {
    items = patch.items.map((item) => ({
      id: createLocalId("chk"),
      projectId,
      title: item.title,
      description: item.description ?? "",
      completed: item.completed,
      sourceFindingId: item.sourceFindingId ?? null,
      createdAt: now,
      updatedAt: now,
    }));
  }

  projects[idx] = {
    ...project,
    checklistItems: items,
    updatedAt: now,
  };
  saveGuestProjects(projects);
  return items;
}

export function addGuestAnalysisVersion(
  projectId: string,
  params: {
    analysis: ValidatedAnalysisResult;
    updatedName?: string;
    updatedOriginalRequest?: string;
  }
): ProjectDetailDTO | null {
  const projects = getGuestProjects();
  const idx = projects.findIndex((p) => p.id === projectId);
  if (idx === -1) return null;

  const project = projects[idx];
  const now = new Date().toISOString();
  const nextVersion = (project.latestAnalysis?.version ?? 0) + 1;
  const newAnalysis: AnalysisDTO = {
    id: createLocalId("ana"),
    projectId,
    version: nextVersion,
    projectOverview: params.analysis.projectOverview,
    findings: params.analysis.findings,
    questions: params.analysis.questions,
    brief: params.analysis.brief,
    verificationSummary: params.analysis.verificationSummary,
    modelUsed: params.analysis.modelUsed,
    createdAt: now,
  };

  const existingTitles = new Set(
    project.checklistItems.map((i) => i.title.trim().toLowerCase())
  );
  const addedChecklist: ChecklistItemDTO[] = params.analysis.checklistDraft
    .filter((item) => !existingTitles.has(item.title.trim().toLowerCase()))
    .map((item) => ({
      id: createLocalId("chk"),
      projectId,
      title: item.title,
      description: item.description,
      completed: false,
      sourceFindingId: item.sourceFindingId,
      createdAt: now,
      updatedAt: now,
    }));

  const updated: ProjectDetailDTO = {
    ...project,
    ...(params.updatedName ? { name: params.updatedName } : {}),
    ...(params.updatedOriginalRequest
      ? { originalRequest: params.updatedOriginalRequest }
      : {}),
    analyses: [newAnalysis, ...project.analyses],
    latestAnalysis: newAnalysis,
    checklistItems: [...project.checklistItems, ...addedChecklist],
    updatedAt: now,
  };

  projects[idx] = updated;
  saveGuestProjects(projects);
  return updated;
}
