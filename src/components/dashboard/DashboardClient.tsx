"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  FolderOpen,
  LogIn,
  Plus,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  getWorkspaceCache,
  invalidateWorkspaceCache,
  prefetchProjectDetail,
  primeDemoWorkspaceCache,
  readPersistedPageCache,
  setWorkspaceCache,
  writePersistedPageCache,
} from "@/lib/cache/workspace-cache";

const MigrationDialog = dynamic(
  () =>
    import("@/components/auth/MigrationDialog").then(
      (mod) => mod.MigrationDialog
    ),
  { ssr: false }
);
import {
  deleteGuestProject,
  getGuestProjects,
  getGuestProjectSummaries,
  markGuestProjectsAsMigrated,
  setAppUsageMode,
} from "@/lib/guest/storage";
import { useDelayedSkeleton } from "@/lib/use-delayed-skeleton";
import type { ProjectDetailDTO, ProjectSummaryDTO } from "@/types/project";

interface CachedDashboardState {
  isGuest: boolean;
  isDemo?: boolean;
  projects: ProjectSummaryDTO[];
}

const DEMO_PROJECT_NAMES = new Set(["E-Commerce Website Development"]);

export function DashboardClient() {
  const router = useRouter();
  const cachedDashboard = getWorkspaceCache<CachedDashboardState>(
    "dashboard:projects"
  );
  const [projects, setProjects] = React.useState<ProjectSummaryDTO[]>(
    cachedDashboard?.projects ?? []
  );
  const [isGuestMode, setIsGuestMode] = React.useState(
    cachedDashboard?.isGuest ?? false
  );
  const [isDemoMode, setIsDemoMode] = React.useState(
    Boolean(cachedDashboard?.isDemo)
  );
  const [resettingDemo, setResettingDemo] = React.useState(false);
  const [unmigratedGuestProjects, setUnmigratedGuestProjects] = React.useState<
    ProjectDetailDTO[]
  >([]);
  const [migrationDialogOpen, setMigrationDialogOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(!cachedDashboard);
  const showSkeleton = useDelayedSkeleton(loading, 150);
  const [error, setError] = React.useState<{
    code?: string;
    message: string;
  } | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  const fetchProjectsData = React.useCallback(async () => {
    const localGuests = getGuestProjects();
    const [res, migRes] = await Promise.all([
      fetch("/api/projects"),
      localGuests.length > 0
        ? fetch("/api/projects/migration-status").catch(() => null)
        : Promise.resolve(null),
    ]);

    if (res.status === 401) {
      setAppUsageMode("guest");
      const guestSummaries = getGuestProjectSummaries();
      const guestState: CachedDashboardState = {
        isGuest: true,
        isDemo: false,
        projects: guestSummaries,
      };
      setWorkspaceCache<CachedDashboardState>("dashboard:projects", guestState);
      writePersistedPageCache("dashboard:projects", guestState);
      return {
        error: null,
        isGuest: true,
        isDemo: false,
        projects: guestSummaries,
        unmigrated: [] as ProjectDetailDTO[],
      };
    }

    const json = await res.json();
    if (!res.ok || !json.success) {
      return {
        error: {
          code: json?.error?.code as string | undefined,
          message:
            (json?.error?.message as string) || "Failed to load projects.",
        },
        isGuest: false,
        isDemo: false,
        projects: null,
        unmigrated: [] as ProjectDetailDTO[],
      };
    }

    const isDemo = Boolean(json.data.isDemo);
    if (!isDemo) {
      setAppUsageMode("authenticated");
    }
    const loadedProjects = json.data.projects as ProjectSummaryDTO[];
    const authState: CachedDashboardState = {
      isGuest: false,
      isDemo,
      projects: loadedProjects,
    };
    setWorkspaceCache<CachedDashboardState>("dashboard:projects", authState);
    setWorkspaceCache("dashboard:fetchedAt", Date.now());
    writePersistedPageCache("dashboard:projects", authState);

    let unmigrated: ProjectDetailDTO[] = [];
    if (!isDemo && migRes) {
      try {
        const migJson = await migRes.json();
        if (migRes.ok && migJson.success) {
          const migratedIds: string[] = migJson.data.migratedSourceIds ?? [];
          if (migratedIds.length > 0) {
            markGuestProjectsAsMigrated(migratedIds);
          }
          const migratedSet = new Set(migratedIds);
          unmigrated = localGuests.filter((p) => !migratedSet.has(p.id));
        }
      } catch {
        unmigrated = localGuests;
      }
    }

    return {
      error: null,
      isGuest: false,
      isDemo,
      projects: loadedProjects,
      unmigrated,
    };
  }, []);

  const loadProjects = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchProjectsData();
      if (result.error) {
        setError(result.error);
      } else if (result.projects) {
        setIsGuestMode(result.isGuest);
        setIsDemoMode(Boolean(result.isDemo));
        setProjects(result.projects);
        setUnmigratedGuestProjects(result.unmigrated);
      }
    } catch {
      setError({
        message: "Network error while loading projects. Please retry.",
      });
    } finally {
      setLoading(false);
    }
  }, [fetchProjectsData]);

  React.useEffect(() => {
    const cachedState = getWorkspaceCache<CachedDashboardState>(
      "dashboard:projects"
    );
    const cachedAt = getWorkspaceCache<number>("dashboard:fetchedAt");
    const localGuests = getGuestProjects();
    if (
      cachedState &&
      cachedAt &&
      Date.now() - cachedAt < 15_000 &&
      (cachedState.isDemo || localGuests.length === 0)
    ) {
      return;
    }

    let active = true;
    const persisted = readPersistedPageCache<CachedDashboardState>(
      "dashboard:projects"
    );
    if (persisted && !getWorkspaceCache("dashboard:projects")) {
      setWorkspaceCache("dashboard:projects", persisted.value);
      setWorkspaceCache("dashboard:fetchedAt", persisted.cachedAt);
      Promise.resolve().then(() => {
        if (!active) return;
        setIsGuestMode(persisted.value.isGuest);
        setIsDemoMode(Boolean(persisted.value.isDemo));
        setProjects(persisted.value.projects);
        setLoading(false);
      });
    }

    fetchProjectsData()
      .then((result) => {
        if (!active) return;
        if (result.error) {
          if (!persisted && !getWorkspaceCache("dashboard:projects")) {
            setError(result.error);
          }
        } else if (result.projects) {
          setIsGuestMode(result.isGuest);
          setIsDemoMode(Boolean(result.isDemo));
          setProjects(result.projects);
          setUnmigratedGuestProjects(result.unmigrated);
        }
      })
      .catch(() => {
        if (active && !persisted && !getWorkspaceCache("dashboard:projects")) {
          setError({
            message: "Network error while loading projects. Please retry.",
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchProjectsData]);

  React.useEffect(() => {
    if (isDemoMode && projects.length === 1) {
      router.prefetch(`/dashboard/projects/${projects[0].id}`);
    }
  }, [isDemoMode, projects, router]);

  const handleDelete = async (project: ProjectSummaryDTO) => {
    if (
      !window.confirm(
        `Delete "${project.name}"? This removes all analysis versions and checklist items.`
      )
    ) {
      return;
    }
    setDeletingId(project.id);
    try {
      if (isGuestMode) {
        deleteGuestProject(project.id);
        setProjects((prev) => {
          const next = prev.filter((p) => p.id !== project.id);
          setWorkspaceCache<CachedDashboardState>("dashboard:projects", {
            isGuest: true,
            projects: next,
          });
          return next;
        });
        return;
      }
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed to delete project.");
      }
      invalidateWorkspaceCache(`project:${project.id}`);
      setProjects((prev) => {
        const next = prev.filter((p) => p.id !== project.id);
        setWorkspaceCache<CachedDashboardState>("dashboard:projects", {
          isGuest: false,
          isDemo: isDemoMode,
          projects: next,
        });
        return next;
      });
    } catch (err) {
      setError({
        message:
          err instanceof Error ? err.message : "Could not delete project.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleResetDemo = async () => {
    if (
      !window.confirm(
        "Reset Demo Mode? This will restore the original single E-Commerce Website Development request and clear any temporary demo analyses or edits."
      )
    ) {
      return;
    }
    setResettingDemo(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || "Failed to reset demo projects.");
      }
      primeDemoWorkspaceCache(json.data);
      if (Array.isArray(json.data.projects)) {
        setIsGuestMode(false);
        setIsDemoMode(true);
        setProjects(json.data.projects as ProjectSummaryDTO[]);
      } else {
        await loadProjects();
      }
    } catch (err) {
      setError({
        message:
          err instanceof Error ? err.message : "Failed to reset demo projects.",
      });
    } finally {
      setResettingDemo(false);
    }
  };

  // Real database-derived summary metrics
  const stats = React.useMemo(() => {
    let analyzedCount = 0;
    let totalQuestions = 0;
    let totalChecklistItems = 0;
    let completedChecklistItems = 0;

    for (const p of projects) {
      if (p.latestAnalysisVersion !== null) analyzedCount += 1;
      totalQuestions += p.counts.questions ?? 0;
      totalChecklistItems += p.counts.checklistTotal;
      completedChecklistItems += p.counts.checklistCompleted;
    }

    const checklistPct =
      totalChecklistItems === 0
        ? 0
        : Math.round((completedChecklistItems / totalChecklistItems) * 100);

    const latestUpdated =
      projects.length > 0
        ? new Date(projects[0].updatedAt).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          })
        : "No activity";

    return {
      totalProjects: projects.length,
      analyzedCount,
      totalQuestions,
      totalChecklistItems,
      completedChecklistItems,
      checklistPct,
      latestUpdated,
    };
  }, [projects]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[#1E293B]">
              Projects
            </h1>
            {isDemoMode && <Badge variant="info">Demo Mode</Badge>}
            {isGuestMode && <Badge variant="unclear">Guest Mode</Badge>}
          </div>
          <p className="text-sm text-[#64748B]">
            {isDemoMode
              ? "Exploring BriefReady with a live AI demo project in an isolated session."
              : isGuestMode
                ? "Projects are saved locally on this browser and device."
                : "Manage client requirement analyses, briefs, and deliverables."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isDemoMode && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleResetDemo()}
              disabled={resettingDemo || loading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${resettingDemo ? "animate-spin" : ""}`}
              />
              {resettingDemo ? "Resetting..." : "Reset Demo"}
            </Button>
          )}
          {isGuestMode && (
            <Link href="/auth">
              <Button variant="outline" size="sm">
                <LogIn className="h-3.5 w-3.5" />
                Sign In to Sync
              </Button>
            </Link>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={loadProjects}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Link href="/dashboard/new">
            <Button variant="primary" size="sm">
              <Plus className="h-3.5 w-3.5" />
              New Project
            </Button>
          </Link>
        </div>
      </div>

      {/* Pending Guest Migration Banner for Authenticated Users */}
      {!loading && !isGuestMode && !isDemoMode && unmigratedGuestProjects.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <UploadCloud className="h-4 w-4 text-[#2563EB] shrink-0" />
            <p className="text-xs text-[#1E293B]">
              You have{" "}
              <span className="font-semibold">
                {unmigratedGuestProjects.length}
              </span>{" "}
              local Guest Mode project
              {unmigratedGuestProjects.length === 1 ? "" : "s"} saved on this
              device.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => setMigrationDialogOpen(true)}
          >
            Import Local Projects
          </Button>
        </div>
      )}

      <MigrationDialog
        open={migrationDialogOpen}
        projects={unmigratedGuestProjects}
        onCompleted={() => {
          setMigrationDialogOpen(false);
          void loadProjects();
        }}
        onNotNow={() => setMigrationDialogOpen(false)}
      />

      {/* Real Database Summary Strip */}
      {!loading && !error && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <div className="text-xs font-medium text-[#64748B]">
              Total Projects
            </div>
            <div className="mt-1 text-2xl font-bold text-[#1E293B]">
              {stats.totalProjects}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <div className="text-xs font-medium text-[#64748B]">
              Analysis Activity
            </div>
            <div className="mt-1 text-2xl font-bold text-[#1E293B]">
              {stats.analyzedCount}
              <span className="ml-2 text-xs font-normal text-[#64748B]">
                Last: {stats.latestUpdated}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <div className="text-xs font-medium text-[#64748B]">
              Clarification Questions
            </div>
            <div className="mt-1 text-2xl font-bold text-[#1E293B]">
              {stats.totalQuestions}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <div className="text-xs font-medium text-[#64748B]">
              Checklist Progress
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-[#1E293B]">
                {stats.checklistPct}%
              </span>
              <span className="text-xs text-[#64748B]">
                ({stats.completedChecklistItems}/{stats.totalChecklistItems})
              </span>
            </div>
          </div>
        </div>
      )}

      {error && (
        <Card className="border-red-200 bg-red-50/70">
          <CardContent className="p-5 flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-red-900">
                {error.code === "DATABASE_NOT_CONFIGURED"
                  ? "Database Configuration Required"
                  : "Unable to Load Projects"}
              </p>
              <p className="text-red-800">{error.message}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {loading ? (
        showSkeleton ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-24 rounded-xl border border-[#E2E8F0] bg-white p-5 animate-pulse"
              >
                <div className="h-4 w-1/3 rounded bg-slate-200" />
                <div className="mt-3 h-3 w-2/3 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : null
      ) : !error && projects.length === 0 ? (
        <Card>
          <CardContent className="py-14 text-center space-y-4">
            <FolderOpen className="mx-auto h-9 w-9 text-[#64748B]" />
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#1E293B]">
                No projects yet
              </h2>
              <p className="text-sm text-[#64748B]">
                Create a project and paste a client request to start an
                evidence-backed analysis.
              </p>
            </div>
            <Link href="/dashboard/new">
              <Button variant="primary">
                <Plus className="h-4 w-4" />
                Create First Project
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[#1E293B]">
            Recent Projects
          </h2>
          <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
            {projects.map((project) => {
              const checklistPct =
                project.counts.checklistTotal === 0
                  ? 0
                  : Math.round(
                      (project.counts.checklistCompleted /
                        project.counts.checklistTotal) *
                        100
                    );

              return (
                <div
                  key={project.id}
                  className="flex flex-col gap-4 p-5 transition-colors hover:bg-[#F8FAFC] md:flex-row md:items-center md:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/dashboard/projects/${project.id}`}
                        onMouseEnter={() => {
                          if (!isGuestMode) prefetchProjectDetail(project.id);
                        }}
                        onFocus={() => {
                          if (!isGuestMode) prefetchProjectDetail(project.id);
                        }}
                        className="text-base font-semibold text-[#1E293B] hover:text-[#2563EB] truncate"
                      >
                        {project.name}
                      </Link>
                      {isDemoMode && DEMO_PROJECT_NAMES.has(project.name) && (
                        <Badge variant="outline">Demo Project</Badge>
                      )}
                      {project.latestAnalysisVersion !== null && (
                        <Badge variant="info">
                          v{project.latestAnalysisVersion}
                        </Badge>
                      )}
                      <span className="text-xs text-[#64748B]">
                        Updated{" "}
                        {new Date(project.updatedAt).toLocaleDateString(
                          undefined,
                          {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          }
                        )}
                      </span>
                    </div>

                    <p className="line-clamp-1 text-sm text-[#64748B]">
                      {project.originalRequest}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                      {project.latestAnalysisVersion === null ? (
                        <>
                          <Badge variant="unclear">Not Analyzed Yet</Badge>
                          <span className="text-[#64748B]">
                            Open project and click Analyse Request to run live AI analysis.
                          </span>
                        </>
                      ) : (
                        <>
                          <Badge variant="confirmed">
                            {project.counts.confirmed} Confirmed
                          </Badge>
                          <Badge variant="unclear">
                            {project.counts.unclear} Unclear
                          </Badge>
                          <Badge variant="missing">
                            {project.counts.missing} Missing
                          </Badge>
                          <span className="text-[#64748B]">
                            {project.counts.questions} Questions
                          </span>
                          <span className="text-[#64748B]">
                            Checklist: {project.counts.checklistCompleted}/
                            {project.counts.checklistTotal} ({checklistPct}%)
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/dashboard/projects/${project.id}`}
                      onMouseEnter={() => {
                        if (!isGuestMode) prefetchProjectDetail(project.id);
                      }}
                      onFocus={() => {
                        if (!isGuestMode) prefetchProjectDetail(project.id);
                      }}
                    >
                      <Button variant="outline" size="sm">
                        Open
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={deletingId === project.id}
                      onClick={() => handleDelete(project)}
                      aria-label={`Delete ${project.name}`}
                    >
                      <Trash2 className="h-4 w-4 text-[#64748B] hover:text-red-600" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
