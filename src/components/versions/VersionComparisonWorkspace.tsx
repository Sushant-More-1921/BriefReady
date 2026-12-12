"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  FileDiff,
  GitCompare,
  History,
  Loader2,
  MinusCircle,
  Pencil,
  PlusCircle,
  Send,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Textarea } from "@/components/ui/input";
import {
  getWorkspaceCache,
  readPersistedPageCache,
  setWorkspaceCache,
  writePersistedPageCache,
} from "@/lib/cache/workspace-cache";
import { useDelayedSkeleton } from "@/lib/use-delayed-skeleton";
import type {
  BriefDiffDTO,
  BriefVersionDTO,
  ComparisonStatus,
  RequestVersionDTO,
  ScopeChangeDTO,
  VersionComparisonDTO,
  VersionsWorkspaceDTO,
} from "@/types/versions";

interface VersionComparisonWorkspaceProps {
  projectId: string;
  latestRequestText: string;
  onVersionCreated?: () => void;
}

function diffStatusBadgeVariant(
  status: ComparisonStatus
): "confirmed" | "missing" | "unclear" | "default" | "flagged" {
  if (status === "Added") return "confirmed";
  if (status === "Removed") return "missing";
  if (status === "Modified") return "unclear";
  if (status === "Needs Review") return "flagged";
  return "default";
}

function diffRowAccent(status: ComparisonStatus): string {
  if (status === "Added") return "border-l-emerald-500";
  if (status === "Removed") return "border-l-red-500";
  if (status === "Modified") return "border-l-amber-500";
  if (status === "Needs Review") return "border-l-amber-600";
  return "border-l-slate-300";
}

export function VersionComparisonWorkspace({
  projectId,
  latestRequestText,
  onVersionCreated,
}: VersionComparisonWorkspaceProps) {
  const cacheKey = `versions:${projectId}`;
  const persisted = readPersistedPageCache<VersionsWorkspaceDTO>(cacheKey);
  const cachedWorkspace =
    getWorkspaceCache<VersionsWorkspaceDTO>(cacheKey) ??
    persisted?.value ??
    null;
  const [workspace, setWorkspace] = React.useState<VersionsWorkspaceDTO | null>(
    cachedWorkspace
  );
  const [loading, setLoading] = React.useState(!cachedWorkspace);
  const showSkeleton = useDelayedSkeleton(loading, 150);
  const [error, setError] = React.useState<string | null>(null);

  // Submit new request version state
  const [newRequestDraft, setNewRequestDraft] =
    React.useState(latestRequestText);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = React.useState(false);
  const [submittingVersion, setSubmittingVersion] = React.useState(false);
  const [submitFeedback, setSubmitFeedback] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Selected versions for comparison
  const [fromVersionId, setFromVersionId] = React.useState<string>(
    cachedWorkspace && cachedWorkspace.versions.length >= 2
      ? cachedWorkspace.versions[1].id
      : ""
  );
  const [toVersionId, setToVersionId] = React.useState<string>(
    cachedWorkspace && cachedWorkspace.versions.length >= 1
      ? cachedWorkspace.versions[0].id
      : ""
  );
  const [activeComparison, setActiveComparison] =
    React.useState<VersionComparisonDTO | null>(
      cachedWorkspace?.comparisons[0] ?? null
    );
  const [comparing, setComparing] = React.useState(false);
  const [compareFilter, setCompareFilter] = React.useState<
    "all" | ComparisonStatus
  >("all");

  // Version & brief inspection state
  const [inspectedVersion, setInspectedVersion] =
    React.useState<RequestVersionDTO | null>(null);
  const [inspectedBrief, setInspectedBrief] =
    React.useState<BriefVersionDTO | null>(null);

  // Brief version comparison
  const [fromBriefId, setFromBriefId] = React.useState<string>(
    cachedWorkspace && cachedWorkspace.briefVersions.length >= 2
      ? cachedWorkspace.briefVersions[1].id
      : ""
  );
  const [toBriefId, setToBriefId] = React.useState<string>(
    cachedWorkspace && cachedWorkspace.briefVersions.length >= 2
      ? cachedWorkspace.briefVersions[0].id
      : ""
  );
  const [briefDiff, setBriefDiff] = React.useState<BriefDiffDTO | null>(null);
  const [comparingBriefs, setComparingBriefs] = React.useState(false);
  const [updatingScopeId, setUpdatingScopeId] = React.useState<string | null>(
    null
  );

  const applyWorkspaceSelection = React.useCallback(
    (data: VersionsWorkspaceDTO) => {
      setWorkspace(data);
      if (data.versions.length >= 2) {
        const newest = data.versions[0];
        const prev = data.versions[1];
        setFromVersionId((curr) => curr || prev.id);
        setToVersionId((curr) => curr || newest.id);
      } else if (data.versions.length === 1) {
        setToVersionId(data.versions[0].id);
      }
      if (data.comparisons.length > 0) {
        setActiveComparison((curr) => curr ?? data.comparisons[0]);
      }
      if (data.briefVersions.length >= 2) {
        setFromBriefId((curr) => curr || data.briefVersions[1].id);
        setToBriefId((curr) => curr || data.briefVersions[0].id);
      }
    },
    []
  );

  const fetchWorkspace = React.useCallback(async () => {
    const res = await fetch(
      `/api/versions?projectId=${encodeURIComponent(projectId)}`
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(
        json?.error?.message || "Failed to load version history."
      );
    }
    const loaded = json.data.workspace as VersionsWorkspaceDTO;
    setWorkspaceCache(cacheKey, loaded);
    setWorkspaceCache(`${cacheKey}:at`, Date.now());
    writePersistedPageCache(cacheKey, loaded);
    return loaded;
  }, [projectId, cacheKey]);

  React.useEffect(() => {
    const cachedAt = getWorkspaceCache<number>(`${cacheKey}:at`);
    if (
      getWorkspaceCache<VersionsWorkspaceDTO>(cacheKey) &&
      cachedAt &&
      Date.now() - cachedAt < 20_000
    ) {
      return;
    }

    let active = true;
    fetchWorkspace()
      .then((data) => {
        if (active) {
          applyWorkspaceSelection(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load version history."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchWorkspace, applyWorkspaceSelection, cacheKey]);

  const handleSubmitNewVersion = async () => {
    setSubmittingVersion(true);
    setSubmitFeedback(null);
    try {
      const res = await fetch("/api/versions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          updatedRequest: newRequestDraft.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(
          json?.error?.message || "Failed to create new request version."
        );
      }

      const fresh = await fetchWorkspace();
      setWorkspace(fresh);
      if (fresh.versions.length >= 2) {
        setFromVersionId(fresh.versions[1].id);
        setToVersionId(fresh.versions[0].id);
      }
      if (json.data.comparison) {
        setActiveComparison(json.data.comparison as VersionComparisonDTO);
      } else if (fresh.comparisons.length > 0) {
        setActiveComparison(fresh.comparisons[0]);
      }
      if (fresh.briefVersions.length >= 2) {
        setFromBriefId(fresh.briefVersions[1].id);
        setToBriefId(fresh.briefVersions[0].id);
      }
      setConfirmSubmitOpen(false);
      setSubmitFeedback({
        type: "success",
        text: `Saved Request v${json.data.version.versionNumber}, Brief v${json.data.briefVersion.versionNumber}, and updated scope comparison.`,
      });
      onVersionCreated?.();
    } catch (err) {
      setConfirmSubmitOpen(false);
      setSubmitFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to create new request version.",
      });
    } finally {
      setSubmittingVersion(false);
    }
  };

  const handleCompareVersions = async (forceRefresh = false) => {
    if (!fromVersionId || !toVersionId || fromVersionId === toVersionId) return;
    setComparing(true);
    setSubmitFeedback(null);
    try {
      const res = await fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          previousVersionId: fromVersionId,
          currentVersionId: toVersionId,
          forceRefresh,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed to compare versions.");
      }
      setActiveComparison(json.data.comparison as VersionComparisonDTO);
      if (json.data.briefDiff) {
        setBriefDiff(json.data.briefDiff as BriefDiffDTO);
      }
    } catch (err) {
      setSubmitFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to compare versions.",
      });
    } finally {
      setComparing(false);
    }
  };

  const handleCompareBriefs = async () => {
    if (!fromBriefId || !toBriefId || fromBriefId === toBriefId) return;
    setComparingBriefs(true);
    try {
      const qs = new URLSearchParams({
        projectId,
        from: fromBriefId,
        to: toBriefId,
      });
      const res = await fetch(`/api/brief-versions?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(
          json?.error?.message || "Failed to compare brief versions."
        );
      }
      setBriefDiff(json.data.diff as BriefDiffDTO);
    } catch (err) {
      setSubmitFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to compare brief versions.",
      });
    } finally {
      setComparingBriefs(false);
    }
  };

  const handleToggleScopeReview = async (sc: ScopeChangeDTO) => {
    const nextStatus =
      sc.reviewStatus === "Reviewed" ? "Pending Review" : "Reviewed";
    setUpdatingScopeId(sc.id);
    try {
      const res = await fetch("/api/scope-changes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          scopeChangeId: sc.id,
          reviewStatus: nextStatus,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(
          json?.error?.message || "Failed to update review status."
        );
      }
      const updated = json.data.scopeChange as ScopeChangeDTO;
      setActiveComparison((prev) =>
        prev
          ? {
              ...prev,
              scopeChanges: prev.scopeChanges.map((item) =>
                item.id === updated.id ? updated : item
              ),
            }
          : prev
      );
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              scopeChanges: prev.scopeChanges.map((item) =>
                item.id === updated.id ? updated : item
              ),
            }
          : prev
      );
    } catch (err) {
      setSubmitFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to update review status.",
      });
    } finally {
      setUpdatingScopeId(null);
    }
  };

  if (loading) {
    if (!showSkeleton) {
      return null;
    }
    return (
      <div className="space-y-4">
        <div className="h-44 rounded-xl border border-[#E2E8F0] bg-white animate-pulse" />
        <div className="h-64 rounded-xl border border-[#E2E8F0] bg-white animate-pulse" />
      </div>
    );
  }

  if (error || !workspace) {
    return (
      <Card className="border-red-200 bg-red-50/70">
        <CardContent className="p-6 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-red-900">
                Could not load version history
              </p>
              <p className="text-xs text-red-800">
                {error || "Version data unavailable."}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.location.reload()}
          >
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const visibleComparisonItems =
    activeComparison?.comparisonItems.filter((item) =>
      compareFilter === "all" ? true : item.status === compareFilter
    ) ?? [];

  const totalChangesDetected = activeComparison
    ? activeComparison.addedCount +
      activeComparison.removedCount +
      activeComparison.modifiedCount +
      activeComparison.needsReviewCount
    : 0;

  return (
    <div className="space-y-6">
      {/* 1. Submit Updated Client Request */}
      <Card>
        <CardHeader className="border-b border-[#E2E8F0] pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Submit Updated Client Request
              </CardTitle>
              <p className="text-xs text-[#64748B] mt-0.5">
                Every update creates a new version (v
                {workspace.latestVersionNumber + 1}), preserves all previous
                versions, generates a new brief version, and detects scope
                changes.
              </p>
            </div>
            <Badge variant="info">
              Current: v{workspace.latestVersionNumber}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-5 space-y-3">
          <Textarea
            rows={5}
            value={newRequestDraft}
            onChange={(e) => setNewRequestDraft(e.target.value)}
            placeholder="Paste the updated client email or revised requirements..."
            disabled={submittingVersion}
            className="font-mono text-xs"
          />

          {submitFeedback && (
            <div
              className={`rounded-lg border px-3.5 py-2 text-xs ${
                submitFeedback.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-red-200 bg-red-50 text-red-800"
              }`}
            >
              {submitFeedback.text}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#64748B]">
              {newRequestDraft.trim().length} characters
            </span>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={
                submittingVersion || newRequestDraft.trim().length < 10
              }
              onClick={() => setConfirmSubmitOpen(true)}
            >
              <Send className="h-3.5 w-3.5" />
              Create Version v{workspace.latestVersionNumber + 1} &amp; Compare
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 2. Version History & Inspector */}
      <Card>
        <CardHeader className="border-b border-[#E2E8F0] pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-[#2563EB]" />
            Request Version History ({workspace.versions.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {workspace.versions.length === 0 ? (
            <p className="p-6 text-center text-sm text-[#64748B]">
              No request versions recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {workspace.versions.map((v) => {
                const isLatest =
                  v.versionNumber === workspace.latestVersionNumber;
                const isInspected = inspectedVersion?.id === v.id;
                return (
                  <div key={v.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={isLatest ? "info" : "outline"}>
                          Version {v.versionNumber}
                        </Badge>
                        {isLatest && <Badge variant="confirmed">Latest</Badge>}
                        <span className="text-xs text-[#64748B]">
                          {new Date(v.createdAt).toLocaleString()}
                        </span>
                        {v.submittedByEmail && (
                          <span className="text-xs text-[#64748B]">
                            · {v.submittedByEmail}
                          </span>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setInspectedVersion(isInspected ? null : v)
                        }
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {isInspected ? "Hide Details" : "Open Version"}
                      </Button>
                    </div>

                    <p className="text-xs text-[#64748B] line-clamp-2 font-mono">
                      {v.requestText}
                    </p>

                    {isInspected && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                        <div className="space-y-1">
                          <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                            Original Request Text (v{v.versionNumber})
                          </p>
                          <pre className="whitespace-pre-wrap rounded-md border border-[#E2E8F0] bg-white p-3 font-mono text-xs text-[#1E293B]">
                            {v.requestText}
                          </pre>
                        </div>

                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                            Extracted Requirements (
                            {v.structuredRequirements.length})
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {v.structuredRequirements.map((req) => (
                              <div
                                key={req.id}
                                className="rounded-md border border-[#E2E8F0] bg-white p-2.5 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-[#1E293B]">
                                    {req.title}
                                  </span>
                                  <Badge
                                    variant={
                                      req.status === "confirmed"
                                        ? "confirmed"
                                        : req.status === "unclear"
                                          ? "unclear"
                                          : "missing"
                                    }
                                  >
                                    {req.status}
                                  </Badge>
                                </div>
                                <p className="text-[11px] text-[#64748B]">
                                  {req.description}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Version Comparison & Scope Change Detection */}
      <Card>
        <CardHeader className="border-b border-[#E2E8F0] pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <GitCompare className="h-4 w-4 text-[#2563EB]" />
                Version Comparison &amp; Scope Change Detection
              </CardTitle>
              <p className="text-xs text-[#64748B] mt-0.5">
                Select any two request versions to inspect added, removed,
                modified, unchanged, and review-required changes.
              </p>
            </div>

            {workspace.versions.length >= 2 && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={fromVersionId}
                  onChange={(e) => setFromVersionId(e.target.value)}
                  aria-label="Previous version"
                  className="h-8 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#1E293B]"
                >
                  {workspace.versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      From v{v.versionNumber}
                    </option>
                  ))}
                </select>
                <ArrowRight className="h-3.5 w-3.5 text-[#64748B]" />
                <select
                  value={toVersionId}
                  onChange={(e) => setToVersionId(e.target.value)}
                  aria-label="Updated version"
                  className="h-8 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#1E293B]"
                >
                  {workspace.versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      To v{v.versionNumber}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={
                    comparing ||
                    !fromVersionId ||
                    !toVersionId ||
                    fromVersionId === toVersionId
                  }
                  onClick={() => void handleCompareVersions(false)}
                >
                  {comparing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Comparing...
                    </>
                  ) : (
                    "Compare Versions"
                  )}
                </Button>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-5 space-y-5">
          {workspace.versions.length < 2 ? (
            <p className="py-6 text-center text-sm text-[#64748B]">
              Submit an updated client request above to generate Version 2 and
              compare scope changes.
            </p>
          ) : !activeComparison ? (
            <p className="py-6 text-center text-sm text-[#64748B]">
              Select two versions and click &ldquo;Compare Versions&rdquo; to
              view differences.
            </p>
          ) : (
            <>
              {/* Scope Change Summary Cards */}
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] font-medium text-[#64748B]">
                    Total Changes
                  </p>
                  <p className="text-xl font-bold text-[#1E293B]">
                    {totalChangesDetected}
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                  <p className="text-[11px] font-medium text-emerald-700">
                    Added
                  </p>
                  <p className="text-xl font-bold text-emerald-700">
                    {activeComparison.addedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50/50 p-3">
                  <p className="text-[11px] font-medium text-red-700">
                    Removed
                  </p>
                  <p className="text-xl font-bold text-red-700">
                    {activeComparison.removedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                  <p className="text-[11px] font-medium text-amber-700">
                    Modified
                  </p>
                  <p className="text-xl font-bold text-amber-700">
                    {activeComparison.modifiedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
                  <p className="text-[11px] font-medium text-[#64748B]">
                    Unchanged
                  </p>
                  <p className="text-xl font-bold text-[#1E293B]">
                    {activeComparison.unchangedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
                  <p className="text-[11px] font-medium text-amber-900">
                    Needs Review
                  </p>
                  <p className="text-xl font-bold text-amber-900">
                    {activeComparison.needsReviewCount}
                  </p>
                </div>
              </div>

              {/* AI Summary vs Client Evidence Notice */}
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1E293B]">
                    Comparison Summary (v
                    {activeComparison.previousVersionNumber ?? "?"} → v
                    {activeComparison.currentVersionNumber ?? "?"})
                  </span>
                  <span className="text-[11px] text-[#64748B]">
                    {new Date(activeComparison.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-sm text-[#1E293B]">
                  {activeComparison.summaryText}
                </p>
                {activeComparison.affectedDeliverables.length > 0 && (
                  <p className="text-xs text-[#64748B]">
                    <span className="font-medium text-[#1E293B]">
                      Potentially affected deliverables:
                    </span>{" "}
                    {activeComparison.affectedDeliverables.join(", ")}
                  </p>
                )}
              </div>

              {/* Filter Bar */}
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    "all",
                    "Added",
                    "Removed",
                    "Modified",
                    "Needs Review",
                    "Unchanged",
                  ] as const
                ).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setCompareFilter(status)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      compareFilter === status
                        ? "border-[#2563EB] bg-blue-50 text-[#2563EB]"
                        : "border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#1E293B]"
                    }`}
                  >
                    {status === "all" ? "All Items" : status}
                  </button>
                ))}
              </div>

              {/* Side-by-Side Comparison Items */}
              <div className="space-y-3">
                {visibleComparisonItems.map((item) => {
                  const matchedScopeChange = activeComparison.scopeChanges.find(
                    (sc) =>
                      sc.requirementTitle === item.title &&
                      sc.changeType === item.status
                  );

                  return (
                    <div
                      key={item.id}
                      className={`rounded-lg border border-[#E2E8F0] border-l-4 ${diffRowAccent(
                        item.status
                      )} bg-white p-4 space-y-3`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {item.status === "Added" && (
                              <PlusCircle className="h-4 w-4 text-emerald-600" />
                            )}
                            {item.status === "Removed" && (
                              <MinusCircle className="h-4 w-4 text-red-600" />
                            )}
                            {item.status === "Modified" && (
                              <Pencil className="h-4 w-4 text-amber-600" />
                            )}
                            {item.status === "Needs Review" && (
                              <AlertTriangle className="h-4 w-4 text-amber-700" />
                            )}
                            {item.status === "Unchanged" && (
                              <CheckCircle2 className="h-4 w-4 text-slate-500" />
                            )}
                            <span className="text-sm font-semibold text-[#1E293B]">
                              {item.title}
                            </span>
                            <Badge variant={diffStatusBadgeVariant(item.status)}>
                              {item.status}
                            </Badge>
                            <Badge variant="outline">{item.classification}</Badge>
                            <Badge variant="outline">{item.impactType}</Badge>
                          </div>
                          <p className="text-xs text-[#64748B]">
                            {item.explanation}
                          </p>
                        </div>

                        {matchedScopeChange && (
                          <Button
                            type="button"
                            variant={
                              matchedScopeChange.reviewStatus === "Reviewed"
                                ? "outline"
                                : "secondary"
                            }
                            size="sm"
                            disabled={updatingScopeId === matchedScopeChange.id}
                            onClick={() =>
                              void handleToggleScopeReview(matchedScopeChange)
                            }
                          >
                            {matchedScopeChange.reviewStatus}
                          </Button>
                        )}
                      </div>

                      {/* Side-by-side requirement & quote boxes */}
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                            Previous (v
                            {activeComparison.previousVersionNumber ?? "?"})
                          </p>
                          <p className="text-xs text-[#1E293B]">
                            {item.previousRequirement ||
                              "Not present in previous version."}
                          </p>
                          {item.previousQuote && (
                            <p className="rounded border-l-2 border-slate-400 bg-white px-2.5 py-1 font-mono text-[11px] text-[#1E293B]">
                              &ldquo;{item.previousQuote}&rdquo;
                            </p>
                          )}
                        </div>

                        <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                            Updated (v
                            {activeComparison.currentVersionNumber ?? "?"})
                          </p>
                          <p className="text-xs text-[#1E293B]">
                            {item.updatedRequirement ||
                              "Not specified in updated version."}
                          </p>
                          {item.updatedQuote && (
                            <p className="rounded border-l-2 border-[#2563EB] bg-white px-2.5 py-1 font-mono text-[11px] text-[#1E293B]">
                              &ldquo;{item.updatedQuote}&rdquo;
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* 4. Project Brief Versioning & Diff */}
      <Card>
        <CardHeader className="border-b border-[#E2E8F0] pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileDiff className="h-4 w-4 text-[#2563EB]" />
                Project Brief Versions ({workspace.briefVersions.length})
              </CardTitle>
              <p className="text-xs text-[#64748B] mt-0.5">
                Every request update preserves prior brief versions and lets you
                compare changes in deliverables and scope.
              </p>
            </div>

            {workspace.briefVersions.length >= 2 && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={fromBriefId}
                  onChange={(e) => setFromBriefId(e.target.value)}
                  aria-label="Previous brief version"
                  className="h-8 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#1E293B]"
                >
                  {workspace.briefVersions.map((b) => (
                    <option key={b.id} value={b.id}>
                      Brief v{b.versionNumber}
                    </option>
                  ))}
                </select>
                <ArrowRight className="h-3.5 w-3.5 text-[#64748B]" />
                <select
                  value={toBriefId}
                  onChange={(e) => setToBriefId(e.target.value)}
                  aria-label="Current brief version"
                  className="h-8 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#1E293B]"
                >
                  {workspace.briefVersions.map((b) => (
                    <option key={b.id} value={b.id}>
                      Brief v{b.versionNumber}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    comparingBriefs ||
                    !fromBriefId ||
                    !toBriefId ||
                    fromBriefId === toBriefId
                  }
                  onClick={() => void handleCompareBriefs()}
                >
                  {comparingBriefs ? "Comparing..." : "Compare Briefs"}
                </Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-5 space-y-4">
          {workspace.briefVersions.length === 0 ? (
            <p className="text-center text-sm text-[#64748B]">
              No brief versions saved yet.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0]">
              {workspace.briefVersions.map((bv) => {
                const isOpen = inspectedBrief?.id === bv.id;
                return (
                  <div key={bv.id} className="p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">
                          Brief v{bv.versionNumber}
                        </Badge>
                        {bv.requestVersionNumber && (
                          <Badge variant="info">
                            Request v{bv.requestVersionNumber}
                          </Badge>
                        )}
                        <span className="text-xs text-[#1E293B]">
                          {bv.changeNote}
                        </span>
                        <span className="text-xs text-[#64748B]">
                          · {new Date(bv.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setInspectedBrief(isOpen ? null : bv)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {isOpen ? "Hide Brief" : "View Brief"}
                      </Button>
                    </div>

                    {isOpen && (
                      <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs space-y-2">
                        <p className="text-[#1E293B]">
                          <span className="font-semibold">Overview:</span>{" "}
                          {bv.briefData.projectOverview}
                        </p>
                        <p className="text-[#1E293B]">
                          <span className="font-semibold">Deliverables:</span>{" "}
                          {bv.briefData.deliverables.join("; ")}
                        </p>
                        <p className="text-[#1E293B]">
                          <span className="font-semibold">
                            Confirmed Scope:
                          </span>{" "}
                          {bv.briefData.confirmedScope.join("; ")}
                        </p>
                        <p className="text-[#1E293B]">
                          <span className="font-semibold">Timeline:</span>{" "}
                          {bv.briefData.timeline} ·{" "}
                          <span className="font-semibold">Budget:</span>{" "}
                          {bv.briefData.budget}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {briefDiff && (
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#1E293B]">
                  Brief Comparison: v{briefDiff.previousVersionNumber} → v
                  {briefDiff.currentVersionNumber}
                </p>
                <Badge variant="info">
                  {briefDiff.totalChangedFields} Changed Section(s)
                </Badge>
              </div>

              {briefDiff.scalarDiffs
                .filter((s) => s.changed)
                .map((s) => (
                  <div
                    key={s.field}
                    className="rounded-md border border-[#E2E8F0] bg-white p-3 text-xs space-y-1"
                  >
                    <p className="font-semibold text-[#1E293B]">{s.label}</p>
                    <p className="text-red-700">− {s.previousValue}</p>
                    <p className="text-emerald-700">+ {s.currentValue}</p>
                  </div>
                ))}

              {briefDiff.listDiffs
                .filter((l) => l.hasChanges)
                .map((l) => (
                  <div
                    key={l.field}
                    className="rounded-md border border-[#E2E8F0] bg-white p-3 text-xs space-y-1"
                  >
                    <p className="font-semibold text-[#1E293B]">{l.label}</p>
                    {l.removed.map((item, i) => (
                      <p key={`rem-${i}`} className="text-red-700">
                        − {item}
                      </p>
                    ))}
                    {l.added.map((item, i) => (
                      <p key={`add-${i}`} className="text-emerald-700">
                        + {item}
                      </p>
                    ))}
                  </div>
                ))}

              {briefDiff.totalChangedFields === 0 && (
                <p className="text-xs text-[#64748B]">
                  No differences detected between these brief versions.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmSubmitOpen}
        title={`Save Request Version v${workspace.latestVersionNumber + 1}?`}
        description="This will preserve all previous request and brief versions, analyze the updated request, create a new brief version, and detect scope changes."
        confirmLabel="Create & Analyze Version"
        confirmVariant="primary"
        busy={submittingVersion}
        onConfirm={() => void handleSubmitNewVersion()}
        onCancel={() => setConfirmSubmitOpen(false)}
      />
    </div>
  );
}
