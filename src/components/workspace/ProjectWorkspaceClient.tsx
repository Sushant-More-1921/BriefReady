"use client";

import * as React from "react";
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
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { AnalysisView } from "@/components/analysis/AnalysisView";
import { QuestionsView } from "@/components/analysis/QuestionsView";
import { BriefEditor } from "@/components/brief-editor/BriefEditor";
import { ChecklistManager } from "@/components/checklist/ChecklistManager";
import { CollaborationDashboard } from "@/components/collaboration/CollaborationDashboard";
import { IntelligenceDashboard } from "@/components/intelligence/IntelligenceDashboard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { VersionComparisonWorkspace } from "@/components/versions/VersionComparisonWorkspace";
import {
  getWorkspaceCache,
  setWorkspaceCache,
} from "@/lib/cache/workspace-cache";
import { restoreOrInitWorkspaceSession } from "@/lib/security/workspace-storage";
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
  const cachedProject = getWorkspaceCache<ProjectDetailDTO>(
    `project:${projectId}`
  );
  const [project, setProject] = React.useState<ProjectDetailDTO | null>(
    cachedProject
  );
  const [selectedVersion, setSelectedVersion] = React.useState<number | null>(
    cachedProject?.latestAnalysis?.version ?? null
  );
  const [loading, setLoading] = React.useState(!cachedProject);
  const [error, setError] = React.useState<string | null>(null);

  const [editingName, setEditingName] = React.useState(false);
  const [nameDraft, setNameDraft] = React.useState(cachedProject?.name ?? "");
  const [savingName, setSavingName] = React.useState(false);

  const [showReanalyze, setShowReanalyze] = React.useState(false);
  const [reanalyzeRequest, setReanalyzeRequest] = React.useState(
    cachedProject?.originalRequest ?? ""
  );
  const [reanalyzing, setReanalyzing] = React.useState(false);
  const [reanalyzeError, setReanalyzeError] = React.useState<string | null>(
    null
  );
  const [copiedRequest, setCopiedRequest] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    (async () => {
      try {
        let res = await fetch(`/api/projects/${projectId}`);
        if (res.status === 401) {
          await restoreOrInitWorkspaceSession();
          res = await fetch(`/api/projects/${projectId}`);
        }
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Failed to load project.");
        }
        if (!active) return;
        const loaded: ProjectDetailDTO = json.data.project;
        setWorkspaceCache(`project:${projectId}`, loaded);
        setProject(loaded);
        setNameDraft(loaded.name);
        setReanalyzeRequest(loaded.originalRequest);
        setSelectedVersion((curr) => curr ?? loaded.latestAnalysis?.version ?? null);
      } catch (err) {
        if (active && !getWorkspaceCache(`project:${projectId}`)) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load project details."
          );
        }
      } finally {
        if (active) setLoading(false);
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
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nameDraft.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed to rename project.");
      }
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
    const res = await fetch(`/api/projects/${project.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      router.push("/dashboard");
    }
  };

  const handleReanalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project) return;
    setReanalyzing(true);
    setReanalyzeError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/reanalyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originalRequest: reanalyzeRequest.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Re-analysis failed.");
      }
      const updated: ProjectDetailDTO = json.data.project;
      setProject(updated);
      setSelectedVersion(updated.latestAnalysis?.version ?? null);
      setReanalyzeRequest(updated.originalRequest);
      setShowReanalyze(false);
    } catch (err) {
      setReanalyzeError(
        err instanceof Error ? err.message : "Re-analysis failed."
      );
    } finally {
      setReanalyzing(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 space-y-4 animate-pulse">
          <div className="h-6 w-1/3 rounded bg-slate-200" />
          <div className="h-4 w-2/3 rounded bg-slate-100" />
          <div className="h-32 w-full rounded bg-slate-100" />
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
                    onClick={() => setShowReanalyze((v) => !v)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Re-analyze
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <pre className="whitespace-pre-wrap rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 font-mono text-xs leading-relaxed text-[#1E293B]">
                {project.originalRequest}
              </pre>

              {showReanalyze && (
                <form
                  onSubmit={handleReanalyze}
                  className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                >
                  <div className="space-y-0.5">
                    <label className="text-xs font-semibold text-[#1E293B]">
                      Update Request &amp; Generate Version{" "}
                      {(project.latestAnalysis?.version ?? 0) + 1}
                    </label>
                    <p className="text-xs text-[#64748B]">
                      Previous analysis versions remain saved in version history.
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
                      ) : (
                        "Run Re-analysis"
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
            />
          ) : (
            <Card>
              <CardContent className="py-10 text-center space-y-3">
                <p className="text-sm text-[#64748B]">
                  No analysis has been generated for this project yet.
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setShowReanalyze(true)}
                >
                  Run Analysis
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {activeTab === "questions" && (
        <QuestionsView questions={activeAnalysis?.questions ?? []} />
      )}

      {activeTab === "brief" &&
        (activeAnalysis ? (
          <BriefEditor
            key={activeAnalysis.id}
            projectId={project.id}
            analysisId={activeAnalysis.id}
            initialBrief={activeAnalysis.brief}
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
          onUpdated={(items) =>
            setProject((prev) =>
              prev ? { ...prev, checklistItems: items } : prev
            )
          }
        />
      )}

      {activeTab === "collaboration" && (
        <CollaborationDashboard
          key={`${project.id}-${activeAnalysis?.id ?? "none"}`}
          projectId={project.id}
          analysisId={activeAnalysis?.id}
        />
      )}

      {activeTab === "versions" && (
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
      )}

      {activeTab === "intelligence" && (
        <IntelligenceDashboard
          key={`${project.id}-${activeAnalysis?.id ?? "none"}`}
          projectId={project.id}
          analysisId={activeAnalysis?.id}
        />
      )}
    </div>
  );
}
