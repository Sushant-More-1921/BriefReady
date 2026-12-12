"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  History,
  Loader2,
  LogIn,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { AnalysisView } from "@/components/analysis/AnalysisView";
import { QuestionsView } from "@/components/analysis/QuestionsView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import {
  fetchProjectDetailOnce,
  getWorkspaceCache,
  invalidateWorkspaceCache,
  primeDemoWorkspaceCache,
  readPersistedPageCache,
  setWorkspaceCache,
  writePersistedPageCache,
} from "@/lib/cache/workspace-cache";

function TabModuleLoader() {
  return (
    <div className="space-y-4">
      <div className="h-32 rounded-xl border border-[#E2E8F0] bg-white animate-pulse" />
      <div className="h-52 rounded-xl border border-[#E2E8F0] bg-white animate-pulse" />
    </div>
  );
}

const BriefEditor = dynamic(
  () => import("@/components/brief-editor/BriefEditor").then((m) => m.BriefEditor),
  { ssr: false, loading: TabModuleLoader }
);
const ChecklistManager = dynamic(
  () =>
    import("@/components/checklist/ChecklistManager").then(
      (m) => m.ChecklistManager
    ),
  { ssr: false, loading: TabModuleLoader }
);
const CollaborationDashboard = dynamic(
  () =>
    import("@/components/collaboration/CollaborationDashboard").then(
      (m) => m.CollaborationDashboard
    ),
  { ssr: false, loading: TabModuleLoader }
);
const VersionComparisonWorkspace = dynamic(
  () =>
    import("@/components/versions/VersionComparisonWorkspace").then(
      (m) => m.VersionComparisonWorkspace
    ),
  { ssr: false, loading: TabModuleLoader }
);
const IntelligenceDashboard = dynamic(
  () =>
    import("@/components/intelligence/IntelligenceDashboard").then(
      (m) => m.IntelligenceDashboard
    ),
  { ssr: false, loading: TabModuleLoader }
);
import {
  addGuestAnalysisVersion,
  deleteGuestProject,
  getGuestProjectById,
  setAppUsageMode,
  updateGuestProject,
} from "@/lib/guest/storage";
import { buildMarkdownExport, buildTextExport } from "@/lib/projects/export";
import { useDelayedSkeleton } from "@/lib/use-delayed-skeleton";
import { normalizeClientRequest } from "@/lib/validators/analysis.schema";
import type { ValidatedAnalysisResult } from "@/types/analysis";
import type { AnalysisDTO, ProjectDetailDTO } from "@/types/project";

export type WorkspaceTab =
  | "analysis"
  | "brief"
  | "questions"
  | "checklist"
  | "collaboration"
  | "versions"
  | "intelligence";

interface ProjectWorkspaceClientProps {
  projectId: string;
  activeTab: WorkspaceTab;
}

export function ProjectWorkspaceClient({
  projectId,
  activeTab,
}: ProjectWorkspaceClientProps) {
  const router = useRouter();
  const cachedMemory = getWorkspaceCache<ProjectDetailDTO>(
    `project:${projectId}`
  );
  const cachedMode = getWorkspaceCache<{ isGuest: boolean; isDemo?: boolean }>(
    `project-mode:${projectId}`
  );
  const [isGuestMode, setIsGuestMode] = React.useState(
    cachedMode?.isGuest ?? false
  );
  const [isDemoMode, setIsDemoMode] = React.useState(
    Boolean(cachedMode?.isDemo)
  );
  const [authResolved, setAuthResolved] = React.useState(Boolean(cachedMemory));
  const [project, setProject] = React.useState<ProjectDetailDTO | null>(
    cachedMemory
  );
  const [selectedVersion, setSelectedVersion] = React.useState<number | null>(
    cachedMemory?.latestAnalysis?.version ?? null
  );
  const [loading, setLoading] = React.useState(!cachedMemory);
  const showWorkspaceSkeleton = useDelayedSkeleton(loading, 150);
  const showTabAuthSkeleton = useDelayedSkeleton(!authResolved, 150);
  const [error, setError] = React.useState<string | null>(null);

  const [editingName, setEditingName] = React.useState(false);
  const [nameDraft, setNameDraft] = React.useState(cachedMemory?.name ?? "");
  const [savingName, setSavingName] = React.useState(false);

  const [showReanalyze, setShowReanalyze] = React.useState(false);
  const [reanalyzeRequest, setReanalyzeRequest] = React.useState(
    cachedMemory?.originalRequest ?? ""
  );
  const [reanalyzing, setReanalyzing] = React.useState(false);
  const [reanalyzeError, setReanalyzeError] = React.useState<string | null>(
    null
  );
  const [reanalyzeNotice, setReanalyzeNotice] = React.useState<string | null>(
    null
  );
  const [copiedRequest, setCopiedRequest] = React.useState(false);
  const [resettingDemo, setResettingDemo] = React.useState(false);

  React.useEffect(() => {
    const cachedAt = getWorkspaceCache<number>(
      `project-fetched-at:${projectId}`
    );
    if (
      getWorkspaceCache<ProjectDetailDTO>(`project:${projectId}`) &&
      cachedAt &&
      Date.now() - cachedAt < 30_000
    ) {
      return;
    }

    let active = true;
    const persisted = readPersistedPageCache<ProjectDetailDTO>(
      `project:${projectId}`
    );
    const persistedMode = readPersistedPageCache<{
      isGuest: boolean;
      isDemo?: boolean;
    }>(`project-mode:${projectId}`);
    if (persisted && persistedMode && !getWorkspaceCache(`project:${projectId}`)) {
      setWorkspaceCache(`project:${projectId}`, persisted.value);
      setWorkspaceCache(`project-mode:${projectId}`, persistedMode.value);
      setWorkspaceCache(`project-fetched-at:${projectId}`, persisted.cachedAt);
      Promise.resolve().then(() => {
        if (!active) return;
        setIsGuestMode(persistedMode.value.isGuest);
        setIsDemoMode(Boolean(persistedMode.value.isDemo));
        setAuthResolved(true);
        setProject(persisted.value);
        setNameDraft(persisted.value.name);
        setReanalyzeRequest(persisted.value.originalRequest);
        setSelectedVersion(
          (curr) => curr ?? persisted.value.latestAnalysis?.version ?? null
        );
        setLoading(false);
      });
      if (Date.now() - persisted.cachedAt < 30_000) {
        return () => {
          active = false;
        };
      }
    }

    (async () => {
      try {
        const localGuest = getGuestProjectById(projectId);
        const cachedAuth = getWorkspaceCache<{ user: unknown | null }>(
          "auth:session"
        );

        // If client already resolved Guest Mode session and local project exists, skip network waterfall
        if (cachedAuth && cachedAuth.user === null && localGuest) {
          if (!active) return;
          setAppUsageMode("guest");
          setIsGuestMode(true);
          setAuthResolved(true);
          setWorkspaceCache(`project:${projectId}`, localGuest);
          setWorkspaceCache(`project-mode:${projectId}`, { isGuest: true });
          setProject(localGuest);
          setNameDraft(localGuest.name);
          setReanalyzeRequest(localGuest.originalRequest);
          setSelectedVersion(
            (curr) => curr ?? localGuest.latestAnalysis?.version ?? null
          );
          return;
        }

        // Try loading authenticated project via deduplicated fetcher (1 roundtrip across mounts)
        const outcome = await fetchProjectDetailOnce(projectId);
        if (outcome.project) {
          if (!active) return;
          const loaded = outcome.project;
          const demo = Boolean(outcome.isDemo);
          if (!demo) {
            setAppUsageMode("authenticated");
          }
          setIsGuestMode(false);
          setIsDemoMode(demo);
          setAuthResolved(true);
          setProject(loaded);
          setNameDraft(loaded.name);
          setReanalyzeRequest(loaded.originalRequest);
          setSelectedVersion(
            (curr) => curr ?? loaded.latestAnalysis?.version ?? null
          );
          return;
        }

        // If unauthorized (401), check guest storage fallback
        if (outcome.status === 401) {
          setAppUsageMode("guest");
          if (!localGuest) {
            throw new Error(
              "Project not found in local Guest Mode storage. Sign in if this project belongs to your account."
            );
          }
          if (!active) return;
          setIsGuestMode(true);
          setAuthResolved(true);
          setWorkspaceCache(`project:${projectId}`, localGuest);
          setWorkspaceCache(`project-mode:${projectId}`, { isGuest: true });
          setProject(localGuest);
          setNameDraft(localGuest.name);
          setReanalyzeRequest(localGuest.originalRequest);
          setSelectedVersion(
            (curr) => curr ?? localGuest.latestAnalysis?.version ?? null
          );
          return;
        }

        if (localGuest && outcome.status === 404) {
          if (!active) return;
          setIsGuestMode(true);
          setAuthResolved(true);
          setWorkspaceCache(`project:${projectId}`, localGuest);
          setWorkspaceCache(`project-mode:${projectId}`, { isGuest: true });
          setProject(localGuest);
          setNameDraft(localGuest.name);
          setReanalyzeRequest(localGuest.originalRequest);
          setSelectedVersion(
            (curr) => curr ?? localGuest.latestAnalysis?.version ?? null
          );
          return;
        }
        throw new Error(outcome.errorMessage || "Failed to load project.");
      } catch (err) {
        if (active && !getWorkspaceCache(`project:${projectId}`)) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load project details."
          );
        }
      } finally {
        if (active) {
          setAuthResolved(true);
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [projectId]);

  const activeAnalysis: AnalysisDTO | null = React.useMemo(() => {
    if (!project) return null;
    if (selectedVersion !== null) {
      return (
        project.analyses.find((a) => a.version === selectedVersion) ??
        project.latestAnalysis
      );
    }
    return project.latestAnalysis;
  }, [project, selectedVersion]);

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !nameDraft.trim()) return;
    setSavingName(true);
    try {
      if (isGuestMode) {
        const updated = updateGuestProject(project.id, {
          name: nameDraft.trim(),
        });
        if (!updated) throw new Error("Failed to rename local project.");
        setProject(updated);
        setEditingName(false);
        return;
      }
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nameDraft.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed to rename project.");
      }
      setWorkspaceCache(`project:${projectId}`, json.data.project);
      setWorkspaceCache(`project-fetched-at:${projectId}`, Date.now());
      writePersistedPageCache(`project:${projectId}`, json.data.project);
      invalidateWorkspaceCache("dashboard:");
      setProject(json.data.project);
      setEditingName(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rename failed.");
    } finally {
      setSavingName(false);
    }
  };

  const handleDelete = async () => {
    if (!project) return;
    if (
      !window.confirm(
        `Delete "${project.name}" permanently? All analysis versions and checklist items will be removed.`
      )
    ) {
      return;
    }
    if (isGuestMode) {
      deleteGuestProject(project.id);
      invalidateWorkspaceCache(`project:${project.id}`);
      invalidateWorkspaceCache("dashboard:");
      router.push("/dashboard");
      return;
    }
    const res = await fetch(`/api/projects/${project.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      invalidateWorkspaceCache(`project:${project.id}`);
      invalidateWorkspaceCache("dashboard:");
      router.push("/dashboard");
    }
  };

  const executeAnalysis = async (rawRequestText: string) => {
    if (!project || reanalyzing) return;
    const trimmed = rawRequestText.trim();
    if (!trimmed) {
      setReanalyzeError("Client request cannot be empty.");
      return;
    }
    setReanalyzing(true);
    setReanalyzeError(null);
    setReanalyzeNotice(null);
    try {
      if (
        project.latestAnalysis &&
        normalizeClientRequest(trimmed) ===
          normalizeClientRequest(project.originalRequest)
      ) {
        setSelectedVersion(project.latestAnalysis.version);
        setReanalyzeRequest(project.originalRequest);
        setShowReanalyze(false);
        setReanalyzeNotice(
          "No changes detected in the client request. Existing Confirmed, Unclear, Missing findings and clarification questions were preserved."
        );
        return;
      }

      if (isGuestMode) {
        const analyzeRes = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectName: project.name,
            originalRequest: trimmed,
          }),
        });
        const analyzeJson = await analyzeRes.json();
        if (!analyzeRes.ok || !analyzeJson.success) {
          throw new Error(
            analyzeJson?.error?.message || "Analysis failed."
          );
        }
        const updated = addGuestAnalysisVersion(project.id, {
          analysis: analyzeJson.data as ValidatedAnalysisResult,
          updatedOriginalRequest: trimmed,
        });
        if (!updated) throw new Error("Failed to save local analysis version.");
        setProject(updated);
        setSelectedVersion(updated.latestAnalysis?.version ?? null);
        setReanalyzeRequest(updated.originalRequest);
        setShowReanalyze(false);
        return;
      }

      const res = await fetch(`/api/projects/${project.id}/reanalyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originalRequest: trimmed,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Analysis failed.");
      }
      const updated: ProjectDetailDTO = json.data.project;
      setWorkspaceCache(`project:${projectId}`, updated);
      setWorkspaceCache(`project-fetched-at:${projectId}`, Date.now());
      writePersistedPageCache(`project:${projectId}`, updated);
      invalidateWorkspaceCache("dashboard:");
      invalidateWorkspaceCache(`intel:${projectId}`);
      invalidateWorkspaceCache(`versions:${projectId}`);
      invalidateWorkspaceCache(`collab:${projectId}`);
      setProject(updated);
      setSelectedVersion(updated.latestAnalysis?.version ?? null);
      setReanalyzeRequest(updated.originalRequest);
      setShowReanalyze(false);
      if (json.data.unchanged) {
        setReanalyzeNotice(
          "No changes detected in the client request. Existing Confirmed, Unclear, Missing findings and clarification questions were preserved."
        );
      }
    } catch (err) {
      setReanalyzeError(
        err instanceof Error ? err.message : "Analysis failed."
      );
    } finally {
      setReanalyzing(false);
    }
  };

  const handleReanalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeAnalysis(reanalyzeRequest);
  };

  const handleResetDemo = async () => {
    if (!isDemoMode || resettingDemo) return;
    if (
      !window.confirm(
        "Reset Demo Mode? This will restore the original E-Commerce Website Development request and clear all temporary demo analysis results."
      )
    ) {
      return;
    }
    setResettingDemo(true);
    setReanalyzeError(null);
    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || "Failed to reset demo.");
      }
      primeDemoWorkspaceCache(json.data);
      const nextProjectId = json.data?.projectId as string | undefined;
      if (nextProjectId) {
        router.push(`/dashboard/projects/${nextProjectId}`);
      } else {
        router.push("/dashboard");
      }
    } catch (err) {
      setReanalyzeError(
        err instanceof Error ? err.message : "Failed to reset demo."
      );
    } finally {
      setResettingDemo(false);
    }
  };

  const triggerClientDownload = (format: "md" | "txt") => {
    if (!project) return;
    const slug =
      project.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || "briefready-project";
    const content =
      format === "md"
        ? buildMarkdownExport(project)
        : buildTextExport(project);
    const blob = new Blob([content], {
      type:
        format === "md"
          ? "text/markdown;charset=utf-8"
          : "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const prefetchTabData = React.useCallback(
    (tabKey: WorkspaceTab) => {
      if (!authResolved || isGuestMode || !project) return;
      const analysisKey = activeAnalysis?.id ?? "latest";

      if (tabKey === "collaboration") {
        const key = `collab:${project.id}:${analysisKey}`;
        if (getWorkspaceCache(key)) return;
        const qs = new URLSearchParams({ projectId: project.id });
        if (activeAnalysis?.id) qs.set("analysisId", activeAnalysis.id);
        void fetch(`/api/share?${qs.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => {
            if (json?.success && json.data?.summary) {
              setWorkspaceCache(key, json.data.summary);
              setWorkspaceCache(`${key}:at`, Date.now());
              writePersistedPageCache(key, json.data.summary);
            }
          })
          .catch(() => {});
      } else if (tabKey === "versions") {
        const key = `versions:${project.id}`;
        if (getWorkspaceCache(key)) return;
        void fetch(
          `/api/versions?projectId=${encodeURIComponent(project.id)}`
        )
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => {
            if (json?.success && json.data?.workspace) {
              setWorkspaceCache(key, json.data.workspace);
              setWorkspaceCache(`${key}:at`, Date.now());
              writePersistedPageCache(key, json.data.workspace);
            }
          })
          .catch(() => {});
      } else if (tabKey === "intelligence") {
        const key = `intel:${project.id}:${analysisKey}`;
        if (getWorkspaceCache(key)) return;
        const qs = new URLSearchParams({ projectId: project.id });
        if (activeAnalysis?.id) qs.set("analysisId", activeAnalysis.id);
        void fetch(`/api/intelligence?${qs.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => {
            if (json?.success && json.data?.summary) {
              setWorkspaceCache(key, json.data.summary);
              setWorkspaceCache(`${key}:at`, Date.now());
              writePersistedPageCache(key, json.data.summary);
            }
          })
          .catch(() => {});
      }
    },
    [authResolved, isGuestMode, project, activeAnalysis]
  );

  // Pre-warm or pre-seed tab caches so first-time tab switches open smoothly
  React.useEffect(() => {
    if (!authResolved || isGuestMode || !project) return;
    if (project.analyses.length === 0) {
      const collabKey = `collab:${project.id}:latest`;
      if (!getWorkspaceCache(collabKey)) {
        setWorkspaceCache(collabKey, {
          projectId: project.id,
          projectName: project.name,
          analysisId: null,
          analysisVersion: null,
          shareStatus: "NotShared",
          activeShare: null,
          shares: [],
          metrics: {
            totalRequirements: 0,
            pendingApprovals: 0,
            approvedRequirements: 0,
            rejectedRequirements: 0,
            totalQuestions: 0,
            answeredQuestions: 0,
            pendingQuestions: 0,
          },
          requirements: [],
          questions: [],
          decisions: [],
          recentActivity: [],
        });
        setWorkspaceCache(`${collabKey}:at`, Date.now());
      }
      const intelKey = `intel:${project.id}:latest`;
      if (!getWorkspaceCache(intelKey)) {
        setWorkspaceCache(intelKey, {
          projectId: project.id,
          projectName: project.name,
          analysisId: null,
          analysisVersion: null,
          needsGeneration: false,
          languageAnalysis: null,
          conflicts: [],
          conflictMetrics: {
            total: 0,
            detected: 0,
            underReview: 0,
            resolved: 0,
            unresolved: 0,
          },
          risks: [],
          riskMetrics: {
            total: 0,
            low: 0,
            medium: 0,
            high: 0,
            open: 0,
            inProgress: 0,
            resolved: 0,
          },
          definitionOfDone: null,
        });
        setWorkspaceCache(`${intelKey}:at`, Date.now());
      }
      return;
    }

    // Staggered background prefetch for analyzed projects so first-time tab clicks are instant
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      if (activeTab !== "intelligence") prefetchTabData("intelligence");
      if (activeTab !== "collaboration") prefetchTabData("collaboration");
      if (activeTab !== "versions") prefetchTabData("versions");
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [authResolved, isGuestMode, project, activeTab, prefetchTabData]);

  if (loading) {
    if (!showWorkspaceSkeleton) {
      return null;
    }
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 space-y-6 animate-pulse">
        {/* Top Bar Skeleton */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="h-5 w-24 rounded bg-slate-200" />
          <div className="flex items-center gap-2">
            <div className="h-8 w-24 rounded-md bg-slate-200" />
            <div className="h-8 w-24 rounded-md bg-slate-200" />
            <div className="h-8 w-20 rounded-md bg-slate-100" />
          </div>
        </div>

        {/* Title Skeleton */}
        <div className="space-y-2">
          <div className="h-7 w-64 rounded bg-slate-200" />
          <div className="h-3.5 w-44 rounded bg-slate-100" />
        </div>

        {/* Sub-navigation Tabs Skeleton */}
        <div className="flex gap-3 border-b border-[#E2E8F0] pb-2.5">
          {[1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="h-5 w-24 rounded bg-slate-100" />
          ))}
        </div>

        {/* Content Skeleton */}
        <div className="space-y-4">
          <div className="h-28 rounded-xl border border-[#E2E8F0] bg-white p-5" />
          <div className="h-56 rounded-xl border border-[#E2E8F0] bg-white p-5" />
        </div>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 space-y-4">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm text-[#64748B] hover:text-[#1E293B]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Projects
        </Link>
        <Card className="border-red-200 bg-red-50/70">
          <CardContent className="p-6 flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-red-900">
                Could not open project
              </p>
              <p className="text-sm text-red-800">
                {error || "Project not found."}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const tabs: Array<{
    key: WorkspaceTab;
    label: string;
    href: string;
    count?: number;
  }> = [
    {
      key: "analysis",
      label: "Analysis",
      href: `/dashboard/projects/${project.id}`,
      count: activeAnalysis?.findings.length,
    },
    {
      key: "questions",
      label: "Questions",
      href: `/dashboard/projects/${project.id}/questions`,
      count: activeAnalysis?.questions.length,
    },
    {
      key: "brief",
      label: "Project Brief",
      href: `/dashboard/projects/${project.id}/brief`,
    },
    {
      key: "checklist",
      label: "Checklist",
      href: `/dashboard/projects/${project.id}/checklist`,
      count: project.checklistItems.length,
    },
    {
      key: "collaboration",
      label: "Collaboration",
      href: `/dashboard/projects/${project.id}/collaboration`,
    },
    {
      key: "versions",
      label: "Versions & Scope",
      href: `/dashboard/projects/${project.id}/versions`,
      count: project.analyses.length,
    },
    {
      key: "intelligence",
      label: "Intelligence",
      href: `/dashboard/projects/${project.id}/intelligence`,
    },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#64748B] hover:text-[#1E293B]"
        >
          <ArrowLeft className="h-4 w-4" />
          All Projects
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {isDemoMode && <Badge variant="info">Demo Mode</Badge>}
          {isDemoMode && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleResetDemo()}
              disabled={resettingDemo || reanalyzing}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${resettingDemo ? "animate-spin" : ""}`}
              />
              {resettingDemo ? "Resetting..." : "Reset Demo"}
            </Button>
          )}
          {isGuestMode && <Badge variant="unclear">Guest Mode (Local)</Badge>}
          {isGuestMode ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => triggerClientDownload("md")}
              >
                <Download className="h-3.5 w-3.5" />
                Export .md
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => triggerClientDownload("txt")}
              >
                <Download className="h-3.5 w-3.5" />
                Export .txt
              </Button>
            </>
          ) : (
            <>
              <a href={`/api/projects/${project.id}/export?format=md`}>
                <Button variant="outline" size="sm">
                  <Download className="h-3.5 w-3.5" />
                  Export .md
                </Button>
              </a>
              <a href={`/api/projects/${project.id}/export?format=txt`}>
                <Button variant="outline" size="sm">
                  <Download className="h-3.5 w-3.5" />
                  Export .txt
                </Button>
              </a>
            </>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={handleDelete}
            className="text-red-600 hover:text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
        </div>
      </div>

      {/* Project Title & Version Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          {editingName ? (
            <form onSubmit={handleRename} className="flex items-center gap-2">
              <Input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="max-w-sm"
              />
              <Button type="submit" variant="primary" size="sm" disabled={savingName}>
                Save
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingName(false);
                  setNameDraft(project.name);
                }}
              >
                Cancel
              </Button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[#1E293B]">
                {project.name}
              </h1>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Rename project"
                onClick={() => setEditingName(true)}
              >
                <Pencil className="h-4 w-4 text-[#64748B]" />
              </Button>
            </div>
          )}
          <p className="text-xs text-[#64748B]">
            Updated {new Date(project.updatedAt).toLocaleString()}
          </p>
        </div>

        {project.analyses.length > 0 && (
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#64748B]" />
            <select
              value={activeAnalysis?.version ?? ""}
              onChange={(e) => setSelectedVersion(Number(e.target.value))}
              aria-label="Select analysis version"
              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E293B]"
            >
              {project.analyses.map((a) => (
                <option key={a.id} value={a.version}>
                  v{a.version} — {new Date(a.createdAt).toLocaleString()}
                  {a.version === project.latestAnalysis?.version
                    ? " (Latest)"
                    : ""}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Sub-navigation Tabs */}
      <nav className="flex gap-1 overflow-x-auto border-b border-[#E2E8F0]">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              onMouseEnter={() => prefetchTabData(tab.key)}
              onFocus={() => prefetchTabData(tab.key)}
              className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? "border-[#2563EB] text-[#2563EB]"
                  : "border-transparent text-[#64748B] hover:text-[#1E293B]"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-xs ${
                    isActive
                      ? "bg-blue-50 text-[#2563EB]"
                      : "bg-slate-100 text-[#64748B]"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Tab Content */}
      {activeTab === "analysis" && (
        <div className="space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm font-semibold">
                  Original Client Request
                </CardTitle>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await navigator.clipboard.writeText(
                        project.originalRequest
                      );
                      setCopiedRequest(true);
                      setTimeout(() => setCopiedRequest(false), 1500);
                    }}
                  >
                    {copiedRequest ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setReanalyzeNotice(null);
                      setReanalyzeError(null);
                      setShowReanalyze((v) => !v);
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {project.latestAnalysis ? "Re-analyze" : "Edit Request"}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <pre className="whitespace-pre-wrap rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 font-mono text-xs leading-relaxed text-[#1E293B]">
                {project.originalRequest}
              </pre>

              {reanalyzeNotice && !showReanalyze && (
                <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs text-[#1E40AF]">
                  {reanalyzeNotice}
                </div>
              )}

              {showReanalyze && (
                <form
                  onSubmit={handleReanalyze}
                  className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                >
                  <div className="space-y-0.5">
                    <label className="text-xs font-semibold text-[#1E293B]">
                      {project.latestAnalysis
                        ? `Update Request & Generate Version ${(project.latestAnalysis?.version ?? 0) + 1}`
                        : "Edit Client Request & Run AI Analysis"}
                    </label>
                    <p className="text-xs text-[#64748B]">
                      {project.latestAnalysis
                        ? "Previous analysis versions remain saved in version history."
                        : "Modify the client request if needed, then click Analyse Request."}
                    </p>
                  </div>
                  <Textarea
                    rows={5}
                    value={reanalyzeRequest}
                    onChange={(e) => setReanalyzeRequest(e.target.value)}
                    disabled={reanalyzing}
                    className="font-mono text-xs"
                  />
                  {reanalyzeError && (
                    <p className="text-xs text-red-600">{reanalyzeError}</p>
                  )}
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowReanalyze(false)}
                      disabled={reanalyzing}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={reanalyzing}
                    >
                      {reanalyzing ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Analyzing...
                        </>
                      ) : project.latestAnalysis ? (
                        "Run Re-analysis"
                      ) : (
                        "Analyse Request"
                      )}
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          {activeAnalysis ? (
            <AnalysisView
              projectOverview={activeAnalysis.projectOverview}
              findings={activeAnalysis.findings}
              verificationSummary={activeAnalysis.verificationSummary}
              originalRequest={project.originalRequest}
              isDemoMode={isDemoMode}
            />
          ) : (
            <Card>
              <CardContent className="py-10 text-center space-y-4">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[#1E293B]">
                    No analysis has been generated for this project yet.
                  </p>
                  <p className="text-xs text-[#64748B] max-w-lg mx-auto">
                    {reanalyzing
                      ? "Running live AI requirement analysis, verifying evidence quotes, and generating clarification questions, brief, and checklist..."
                      : "Click Analyse Request to analyze the client message and populate requirements, evidence quotations, clarification questions, project brief, and deliverables."}
                  </p>
                </div>
                {reanalyzeError && !showReanalyze && (
                  <p className="text-xs text-red-600">{reanalyzeError}</p>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={reanalyzing}
                    onClick={() => void executeAnalysis(reanalyzeRequest)}
                  >
                    {reanalyzing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Analyzing Request...
                      </>
                    ) : (
                      "Analyse Request"
                    )}
                  </Button>
                  {!showReanalyze && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={reanalyzing}
                      onClick={() => setShowReanalyze(true)}
                    >
                      Edit Request
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {activeTab === "questions" &&
        (activeAnalysis ? (
          <QuestionsView questions={activeAnalysis.questions} />
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-sm text-[#64748B]">
              Run an analysis first to generate clarification questions from
              unclear and missing requirements.
            </CardContent>
          </Card>
        ))}

      {activeTab === "brief" &&
        (activeAnalysis ? (
          <BriefEditor
            key={activeAnalysis.id}
            projectId={project.id}
            analysisId={activeAnalysis.id}
            initialBrief={activeAnalysis.brief}
            isGuestMode={isGuestMode}
            onSaved={(updatedBrief) => {
              setProject((prev) => {
                if (!prev) return prev;
                return {
                  ...prev,
                  analyses: prev.analyses.map((a) =>
                    a.id === activeAnalysis.id
                      ? { ...a, brief: updatedBrief }
                      : a
                  ),
                  latestAnalysis:
                    prev.latestAnalysis?.id === activeAnalysis.id
                      ? { ...prev.latestAnalysis, brief: updatedBrief }
                      : prev.latestAnalysis,
                };
              });
            }}
          />
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-sm text-[#64748B]">
              Run an analysis first to generate an editable project brief.
            </CardContent>
          </Card>
        ))}

      {activeTab === "checklist" && (
        <ChecklistManager
          key={project.id}
          projectId={project.id}
          initialItems={project.checklistItems}
          isGuestMode={isGuestMode}
          onUpdated={(items) =>
            setProject((prev) =>
              prev ? { ...prev, checklistItems: items } : prev
            )
          }
        />
      )}

      {activeTab === "collaboration" &&
        (!authResolved ? (
          showTabAuthSkeleton ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-32 rounded-xl border border-[#E2E8F0] bg-white" />
              <div className="h-48 rounded-xl border border-[#E2E8F0] bg-white" />
            </div>
          ) : null
        ) : isGuestMode ? (
          <Card>
            <CardContent className="py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#1E293B]">
                Sign in to share briefs and collect client approvals
              </p>
              <p className="text-xs text-[#64748B] max-w-md mx-auto">
                Client Collaboration links are persisted on your BriefReady
                account. Sign in to import this local project and generate
                secure client sharing links.
              </p>
              <Link href="/auth">
                <Button variant="primary" size="sm">
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In &amp; Import Project
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <CollaborationDashboard
            key={`${project.id}-${activeAnalysis?.id ?? "none"}`}
            projectId={project.id}
            analysisId={activeAnalysis?.id}
          />
        ))}

      {activeTab === "versions" &&
        (!authResolved ? (
          showTabAuthSkeleton ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-40 rounded-xl border border-[#E2E8F0] bg-white" />
              <div className="h-56 rounded-xl border border-[#E2E8F0] bg-white" />
            </div>
          ) : null
        ) : isGuestMode ? (
          <Card>
            <CardContent className="py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#1E293B]">
                Sign in to unlock Scope Change Detection &amp; Version History
              </p>
              <p className="text-xs text-[#64748B] max-w-md mx-auto">
                Your local project versions are preserved in Guest Mode. Sign in
                to import this project and compare scope changes in your account.
              </p>
              <Link href="/auth">
                <Button variant="primary" size="sm">
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In &amp; Import Project
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <VersionComparisonWorkspace
            key={project.id}
            projectId={project.id}
            latestRequestText={project.originalRequest}
            onVersionCreated={() => {
              void fetch(`/api/projects/${project.id}`)
                .then((r) => r.json())
                .then((json) => {
                  if (json?.success && json.data?.project) {
                    setProject(json.data.project as ProjectDetailDTO);
                  }
                })
                .catch(() => {});
            }}
          />
        ))}

      {activeTab === "intelligence" &&
        (!authResolved ? (
          showTabAuthSkeleton ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-28 rounded-xl border border-[#E2E8F0] bg-white" />
              <div className="h-56 rounded-xl border border-[#E2E8F0] bg-white" />
            </div>
          ) : null
        ) : isGuestMode ? (
          <Card>
            <CardContent className="py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#1E293B]">
                Sign in to save Conflicts, Project Risks &amp; Definition of Done
              </p>
              <p className="text-xs text-[#64748B] max-w-md mx-auto">
                Multilingual language detection works automatically in Guest
                Mode. Sign in to import this project and persist conflict, risk,
                and Definition of Done tracking.
              </p>
              <Link href="/auth">
                <Button variant="primary" size="sm">
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In &amp; Import Project
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <IntelligenceDashboard
            key={`${project.id}-${activeAnalysis?.id ?? "none"}`}
            projectId={project.id}
            analysisId={activeAnalysis?.id}
          />
        ))}
    </div>
  );
}
