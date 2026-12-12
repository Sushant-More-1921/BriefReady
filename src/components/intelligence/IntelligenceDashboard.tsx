"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ClipboardCheck,
  Globe,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  getWorkspaceCache,
  readPersistedPageCache,
  setWorkspaceCache,
  writePersistedPageCache,
} from "@/lib/cache/workspace-cache";
import { useDelayedSkeleton } from "@/lib/use-delayed-skeleton";
import type {
  ConflictStatus,
  DefinitionOfDoneDTO,
  DoDItemDTO,
  IntelligenceSummaryDTO,
  ProjectRiskDTO,
  RequirementConflictDTO,
  RiskLevel,
  RiskStatus,
} from "@/types/intelligence";

interface IntelligenceDashboardProps {
  projectId: string;
  analysisId?: string;
}

function conflictStatusVariant(
  status: ConflictStatus
): "confirmed" | "unclear" | "missing" | "flagged" {
  if (status === "Resolved") return "confirmed";
  if (status === "Under Review") return "unclear";
  if (status === "Unresolved") return "missing";
  return "flagged";
}

function riskLevelVariant(
  level: RiskLevel
): "missing" | "unclear" | "default" {
  if (level === "High") return "missing";
  if (level === "Medium") return "unclear";
  return "default";
}

export function IntelligenceDashboard({
  projectId,
  analysisId,
}: IntelligenceDashboardProps) {
  const cacheKey = `intel:${projectId}:${analysisId ?? "latest"}`;
  const persisted = readPersistedPageCache<IntelligenceSummaryDTO>(cacheKey);
  const cached =
    getWorkspaceCache<IntelligenceSummaryDTO>(cacheKey) ??
    persisted?.value ??
    null;

  const [summary, setSummary] = React.useState<IntelligenceSummaryDTO | null>(
    cached
  );
  const summaryRef = React.useRef<IntelligenceSummaryDTO | null>(cached);
  React.useEffect(() => {
    summaryRef.current = summary;
  }, [summary]);
  const [loading, setLoading] = React.useState(!cached);
  const showSkeleton = useDelayedSkeleton(loading, 150);
  const [generating, setGenerating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // DoD edit / filter / add state
  const [dodFilter, setDodFilter] = React.useState<
    "all" | "Pending" | "Completed"
  >("all");
  const [editingDodId, setEditingDodId] = React.useState<string | null>(null);
  const [editingCriterion, setEditingCriterion] = React.useState("");
  const [newCriterion, setNewCriterion] = React.useState("");
  const [newRequirement, setNewRequirement] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const runIntelligenceGeneration = React.useCallback(
    async (forceRefresh: boolean) => {
      setGenerating(true);
      setFeedback(null);
      const prev = summaryRef.current;
      const prevRiskSig = prev?.risks.map((r) => r.id).join(",") ?? null;
      const prevDodUpdatedAt = prev?.definitionOfDone?.updatedAt ?? null;
      try {
        const res = await fetch("/api/intelligence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId,
            ...(analysisId ? { analysisId } : {}),
            forceRefresh,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(
            json?.error?.message || "Failed to generate advanced intelligence."
          );
        }
        const loaded = json.data.summary as IntelligenceSummaryDTO;
        setWorkspaceCache(cacheKey, loaded);
        setWorkspaceCache(`${cacheKey}:at`, Date.now());
        writePersistedPageCache(cacheKey, loaded);
        setSummary(loaded);
        if (forceRefresh) {
          const nextRiskSig = loaded.risks.map((r) => r.id).join(",");
          const unchanged =
            prev !== null &&
            prevRiskSig === nextRiskSig &&
            prevDodUpdatedAt === (loaded.definitionOfDone?.updatedAt ?? null);
          setFeedback({
            type: "success",
            text: unchanged
              ? "No changes detected in client request or requirements. Existing conflicts, risks, and Definition of Done were preserved."
              : "Advanced intelligence refreshed.",
          });
        }
      } catch (err) {
        setFeedback({
          type: "error",
          text:
            err instanceof Error
              ? err.message
              : "Failed to generate advanced intelligence.",
        });
      } finally {
        setGenerating(false);
      }
    },
    [projectId, analysisId, cacheKey]
  );

  React.useEffect(() => {
    const cachedAt = getWorkspaceCache<number>(`${cacheKey}:at`);
    const mem = getWorkspaceCache<IntelligenceSummaryDTO>(cacheKey);
    let active = true;
    if (mem && cachedAt && Date.now() - cachedAt < 20_000) {
      if (mem.needsGeneration && mem.analysisId) {
        Promise.resolve().then(() => {
          if (active) void runIntelligenceGeneration(false);
        });
      }
      return () => {
        active = false;
      };
    }

    const qs = new URLSearchParams({ projectId });
    if (analysisId) qs.set("analysisId", analysisId);

    fetch(`/api/intelligence?${qs.toString()}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(
            json?.error?.message || "Failed to load advanced intelligence."
          );
        }
        return json.data.summary as IntelligenceSummaryDTO;
      })
      .then((loaded) => {
        if (!active) return;
        setWorkspaceCache(cacheKey, loaded);
        setWorkspaceCache(`${cacheKey}:at`, Date.now());
        writePersistedPageCache(cacheKey, loaded);
        setSummary(loaded);
        setError(null);
        if (loaded.needsGeneration && loaded.analysisId) {
          void runIntelligenceGeneration(false);
        }
      })
      .catch((err) => {
        if (active && !getWorkspaceCache(cacheKey)) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load advanced intelligence."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectId, analysisId, cacheKey, runIntelligenceGeneration]);

  const handleUpdateConflict = async (
    conflict: RequirementConflictDTO,
    status: ConflictStatus
  ) => {
    setBusyId(conflict.id);
    try {
      const res = await fetch("/api/conflicts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          conflictId: conflict.id,
          status,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(
          json?.error?.message || "Failed to update conflict status."
        );
      }
      const updated = json.data.conflict as RequirementConflictDTO;
      setSummary((prev) => {
        if (!prev) return prev;
        const conflicts = prev.conflicts.map((c) =>
          c.id === updated.id ? updated : c
        );
        const next: IntelligenceSummaryDTO = {
          ...prev,
          conflicts,
          conflictMetrics: {
            total: conflicts.length,
            detected: conflicts.filter((c) => c.status === "Detected").length,
            underReview: conflicts.filter((c) => c.status === "Under Review")
              .length,
            resolved: conflicts.filter((c) => c.status === "Resolved").length,
            unresolved: conflicts.filter((c) => c.status !== "Resolved").length,
          },
        };
        setWorkspaceCache(cacheKey, next);
        return next;
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to update conflict status.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateRisk = async (risk: ProjectRiskDTO, status: RiskStatus) => {
    setBusyId(risk.id);
    try {
      const res = await fetch("/api/risks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          riskId: risk.id,
          status,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed to update risk status.");
      }
      const updated = json.data.risk as ProjectRiskDTO;
      setSummary((prev) => {
        if (!prev) return prev;
        const risks = prev.risks.map((r) =>
          r.id === updated.id ? updated : r
        );
        const next: IntelligenceSummaryDTO = {
          ...prev,
          risks,
          riskMetrics: {
            total: risks.length,
            low: risks.filter((r) => r.riskLevel === "Low").length,
            medium: risks.filter((r) => r.riskLevel === "Medium").length,
            high: risks.filter((r) => r.riskLevel === "High").length,
            open: risks.filter((r) => r.status === "Open").length,
            inProgress: risks.filter((r) => r.status === "In Progress").length,
            resolved: risks.filter((r) => r.status === "Resolved").length,
          },
        };
        setWorkspaceCache(cacheKey, next);
        return next;
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to update risk status.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handlePatchDoD = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/definition-of-done", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId, ...payload }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(
        json?.error?.message || "Failed to update Definition of Done."
      );
    }
    const updatedDod = json.data.definitionOfDone as DefinitionOfDoneDTO;
    setSummary((prev) => {
      if (!prev) return prev;
      const next = { ...prev, definitionOfDone: updatedDod };
      setWorkspaceCache(cacheKey, next);
      return next;
    });
  };

  const handleToggleDoDItem = async (item: DoDItemDTO) => {
    setBusyId(item.id);
    try {
      await handlePatchDoD({
        action: "toggle",
        itemId: item.id,
        status: item.status === "Completed" ? "Pending" : "Completed",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update criterion.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEditDoD = async (item: DoDItemDTO) => {
    if (!editingCriterion.trim()) return;
    setBusyId(item.id);
    try {
      await handlePatchDoD({
        action: "edit",
        itemId: item.id,
        criterion: editingCriterion.trim(),
      });
      setEditingDodId(null);
      setEditingCriterion("");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to edit criterion.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteDoDItem = async (item: DoDItemDTO) => {
    setBusyId(item.id);
    try {
      await handlePatchDoD({ action: "delete", itemId: item.id });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete criterion.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleAddDoDItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary?.definitionOfDone || !newCriterion.trim() || !newRequirement.trim()) {
      return;
    }
    setBusyId("add-dod");
    try {
      await handlePatchDoD({
        action: "add",
        definitionOfDoneId: summary.definitionOfDone.id,
        criterion: newCriterion.trim(),
        relatedRequirement: newRequirement.trim(),
      });
      setNewCriterion("");
      setNewRequirement("");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to add criterion.",
      });
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    if (!showSkeleton) {
      return null;
    }
    return (
      <div className="space-y-4">
        <div className="h-28 rounded-xl border border-[#E2E8F0] bg-white animate-pulse" />
        <div className="h-64 rounded-xl border border-[#E2E8F0] bg-white animate-pulse" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <Card className="border-red-200 bg-red-50/70">
        <CardContent className="p-6 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-red-900">
              Could not load advanced intelligence
            </p>
            <p className="text-xs text-red-800">
              {error || "Intelligence data unavailable."}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!summary.analysisId) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-[#64748B]">
          Run requirement analysis first to detect language, conflicts, project
          risks, and Definition of Done criteria.
        </CardContent>
      </Card>
    );
  }

  const dod = summary.definitionOfDone;
  const visibleDodItems =
    dod?.items.filter((item) =>
      dodFilter === "all" ? true : item.status === dodFilter
    ) ?? [];

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#1E293B]">
            Multilingual &amp; Advanced Intelligence
          </h2>
          <p className="text-sm text-[#64748B]">
            Language detection, requirement conflicts, potential risks, and
            Definition of Done criteria.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={generating}
          onClick={() => void runIntelligenceGeneration(true)}
        >
          {generating ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Analyzing...
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Intelligence
            </>
          )}
        </Button>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2 text-xs ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Summary KPI Row */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-medium text-[#64748B]">
              Language Detected
            </p>
            <p className="text-base font-bold text-[#1E293B]">
              {summary.languageAnalysis?.detectedLanguage ?? "English"}
            </p>
            <p className="text-[11px] text-[#64748B]">
              {summary.languageAnalysis?.isMixedLanguage
                ? "Mixed-language input"
                : "Single language"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-medium text-[#64748B]">
              Requirement Conflicts
            </p>
            <p className="text-2xl font-bold text-[#1E293B]">
              {summary.conflictMetrics.total}
            </p>
            <p className="text-[11px] text-[#64748B]">
              {summary.conflictMetrics.unresolved} unresolved ·{" "}
              {summary.conflictMetrics.resolved} resolved
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-medium text-[#64748B]">Project Risks</p>
            <p className="text-2xl font-bold text-[#1E293B]">
              {summary.riskMetrics.total}
            </p>
            <p className="text-[11px] text-[#64748B]">
              {summary.riskMetrics.high} High · {summary.riskMetrics.medium}{" "}
              Med · {summary.riskMetrics.low} Low
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-medium text-[#64748B]">
              Definition of Done
            </p>
            <p className="text-2xl font-bold text-[#2563EB]">
              {dod?.metrics.percentage ?? 0}%
            </p>
            <p className="text-[11px] text-[#64748B]">
              {dod?.metrics.completed ?? 0}/{dod?.metrics.total ?? 0} criteria
              completed
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 1. Language Analysis */}
      {summary.languageAnalysis && (
        <Card>
          <CardHeader className="border-b border-[#E2E8F0] pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Globe className="h-4 w-4 text-[#2563EB]" />
              Language Analysis
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  summary.languageAnalysis.supported ? "confirmed" : "flagged"
                }
              >
                {summary.languageAnalysis.detectedLanguage}
              </Badge>
              <Badge variant="outline">
                Status: {summary.languageAnalysis.analysisStatus}
              </Badge>
              <Badge variant="outline">
                Mixed Language:{" "}
                {summary.languageAnalysis.isMixedLanguage ? "Yes" : "No"}
              </Badge>
              <Badge variant="outline">
                Confidence: {summary.languageAnalysis.confidence}
              </Badge>
            </div>
            {summary.languageAnalysis.warningMessage && (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {summary.languageAnalysis.warningMessage}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* 2. Requirement Conflicts */}
      <Card>
        <CardHeader className="border-b border-[#E2E8F0] pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="h-4 w-4 text-[#2563EB]" />
              Conflicting Requirements ({summary.conflictMetrics.total})
            </CardTitle>
            <div className="flex items-center gap-2 text-xs text-[#64748B]">
              <span>{summary.conflictMetrics.unresolved} Unresolved</span>
              <span>·</span>
              <span>{summary.conflictMetrics.resolved} Resolved</span>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {generating && summary.conflicts.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#64748B]">
              Scanning requirements for contradictions...
            </div>
          ) : summary.conflicts.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#64748B]">
              No contradictory requirements detected in this analysis.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {summary.conflicts.map((c) => (
                <div key={c.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={riskLevelVariant(c.severity)}>
                          {c.severity} Severity
                        </Badge>
                        <Badge variant={conflictStatusVariant(c.status)}>
                          {c.status}
                        </Badge>
                      </div>
                      <p className="text-sm font-semibold text-[#1E293B]">
                        {c.requirementATitle} vs {c.requirementBTitle}
                      </p>
                      <p className="text-xs text-[#64748B]">{c.explanation}</p>
                    </div>

                    <select
                      value={c.status}
                      disabled={busyId === c.id}
                      aria-label={`Conflict status for ${c.requirementATitle}`}
                      onChange={(e) =>
                        void handleUpdateConflict(
                          c,
                          e.target.value as ConflictStatus
                        )
                      }
                      className="h-8 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#1E293B]"
                    >
                      <option value="Detected">Detected</option>
                      <option value="Under Review">Under Review</option>
                      <option value="Resolved">Resolved</option>
                      <option value="Unresolved">Unresolved</option>
                    </select>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1">
                      <p className="text-[11px] font-semibold text-[#64748B]">
                        Statement A: {c.requirementATitle}
                      </p>
                      <p className="font-mono text-xs text-[#1E293B]">
                        {c.requirementAQuote
                          ? `"${c.requirementAQuote}"`
                          : "No verbatim quote available."}
                      </p>
                    </div>
                    <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1">
                      <p className="text-[11px] font-semibold text-[#64748B]">
                        Statement B: {c.requirementBTitle}
                      </p>
                      <p className="font-mono text-xs text-[#1E293B]">
                        {c.requirementBQuote
                          ? `"${c.requirementBQuote}"`
                          : "No verbatim quote available."}
                      </p>
                    </div>
                  </div>

                  <p className="rounded-md border border-blue-200 bg-blue-50/60 px-3 py-2 text-xs text-blue-900">
                    <span className="font-semibold">
                      Clarification question:
                    </span>{" "}
                    {c.clarificationQuestion}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Project Risks */}
      <Card>
        <CardHeader className="border-b border-[#E2E8F0] pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-[#2563EB]" />
                Potential Project Risks ({summary.riskMetrics.total})
              </CardTitle>
              <p className="text-xs text-[#64748B] mt-0.5">
                AI-identified potential implementation risks for owner review.
              </p>
            </div>
            <div className="text-xs text-[#64748B]">
              {summary.riskMetrics.open} Open ·{" "}
              {summary.riskMetrics.inProgress} In Progress ·{" "}
              {summary.riskMetrics.resolved} Resolved
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {summary.risks.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#64748B]">
              {generating
                ? "Identifying project risks..."
                : "No project risks recorded."}
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {summary.risks.map((risk) => (
                <div key={risk.id} className="p-4 sm:p-5 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 max-w-3xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={riskLevelVariant(risk.riskLevel)}>
                          {risk.riskLevel} Risk
                        </Badge>
                        <Badge variant="outline">
                          {risk.relatedRequirement}
                        </Badge>
                        <Badge
                          variant={
                            risk.status === "Resolved"
                              ? "confirmed"
                              : risk.status === "In Progress"
                                ? "unclear"
                                : "default"
                          }
                        >
                          {risk.status}
                        </Badge>
                      </div>
                      <p className="text-sm font-semibold text-[#1E293B]">
                        {risk.title}
                      </p>
                      <p className="text-xs text-[#64748B] leading-relaxed">
                        {risk.description}
                      </p>
                    </div>

                    <select
                      value={risk.status}
                      disabled={busyId === risk.id}
                      aria-label={`Risk status for ${risk.title}`}
                      onChange={(e) =>
                        void handleUpdateRisk(risk, e.target.value as RiskStatus)
                      }
                      className="h-8 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#1E293B]"
                    >
                      <option value="Open">Open</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </div>

                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs space-y-1">
                    <p className="text-[#1E293B]">
                      <span className="font-medium">Reason:</span>{" "}
                      {risk.evidenceOrReason}
                    </p>
                    <p className="text-[#64748B]">
                      <span className="font-medium text-[#1E293B]">
                        Suggested Mitigation:
                      </span>{" "}
                      {risk.mitigation}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4. Definition of Done (DoD) */}
      <Card>
        <CardHeader className="border-b border-[#E2E8F0] pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ClipboardCheck className="h-4 w-4 text-[#2563EB]" />
                Definition of Done ({dod?.metrics.completed ?? 0}/
                {dod?.metrics.total ?? 0})
              </CardTitle>
              <p className="text-xs text-[#64748B] mt-0.5">
                {dod?.summary ||
                  "Measurable completion criteria derived from confirmed requirements."}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {(["all", "Pending", "Completed"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setDodFilter(f)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    dodFilter === f
                      ? "border-[#2563EB] bg-blue-50 text-[#2563EB]"
                      : "border-[#E2E8F0] bg-white text-[#64748B]"
                  }`}
                >
                  {f === "all" ? "All" : f}
                </button>
              ))}
            </div>
          </div>

          {dod && (
            <div className="pt-2 space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-[#2563EB] transition-all"
                  style={{ width: `${dod.metrics.percentage}%` }}
                />
              </div>
              <p className="text-[11px] text-[#64748B]">
                {dod.metrics.percentage}% completed · {dod.metrics.pending}{" "}
                pending
              </p>
            </div>
          )}
        </CardHeader>

        <CardContent className="p-5 space-y-4">
          {!dod || visibleDodItems.length === 0 ? (
            <p className="py-4 text-center text-sm text-[#64748B]">
              {generating
                ? "Generating Definition of Done criteria..."
                : "No Definition of Done criteria match this filter."}
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0]">
              {visibleDodItems.map((item) => {
                const isEditing = editingDodId === item.id;
                const isDone = item.status === "Completed";
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-start justify-between gap-3 p-3.5"
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-[220px]">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        aria-label={`Mark "${item.criterion}" as ${
                          isDone ? "Pending" : "Completed"
                        }`}
                        onClick={() => void handleToggleDoDItem(item)}
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border cursor-pointer ${
                          isDone
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-slate-300 bg-white text-transparent hover:border-[#2563EB]"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>

                      <div className="space-y-1 flex-1">
                        {isEditing ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <Input
                              value={editingCriterion}
                              onChange={(e) =>
                                setEditingCriterion(e.target.value)
                              }
                              className="flex-1 min-w-[200px]"
                            />
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              disabled={busyId === item.id}
                              onClick={() => void handleSaveEditDoD(item)}
                            >
                              Save
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setEditingDodId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <p
                            className={`text-sm ${
                              isDone
                                ? "line-through text-[#64748B]"
                                : "text-[#1E293B]"
                            }`}
                          >
                            {item.criterion}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">
                            {item.relatedRequirement}
                          </Badge>
                          <Badge
                            variant={isDone ? "confirmed" : "default"}
                          >
                            {item.status}
                          </Badge>
                          {item.needsClarification && (
                            <Badge variant="unclear">
                              Needs Clarification
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Edit criterion"
                        onClick={() => {
                          setEditingDodId(item.id);
                          setEditingCriterion(item.criterion);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5 text-[#64748B]" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Delete criterion"
                        disabled={busyId === item.id}
                        onClick={() => void handleDeleteDoDItem(item)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {dod && (
            <form
              onSubmit={handleAddDoDItem}
              className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E8F0]"
            >
              <Input
                value={newRequirement}
                onChange={(e) => setNewRequirement(e.target.value)}
                placeholder="Related requirement (e.g., Contact Form)"
                className="sm:w-56"
              />
              <Input
                value={newCriterion}
                onChange={(e) => setNewCriterion(e.target.value)}
                placeholder="Add completion criterion..."
                className="flex-1 min-w-[220px]"
              />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={
                  busyId === "add-dod" ||
                  !newCriterion.trim() ||
                  !newRequirement.trim()
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Add Criterion
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
