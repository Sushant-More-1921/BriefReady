"use client";

import * as React from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  HelpCircle,
  History,
  MessageSquare,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getWorkspaceCache,
  readPersistedPageCache,
  setWorkspaceCache,
  writePersistedPageCache,
} from "@/lib/cache/workspace-cache";
import { useDelayedSkeleton } from "@/lib/use-delayed-skeleton";
import type {
  ApprovalStatus,
  CollaborationSummaryDTO,
} from "@/types/collaboration";
import { ShareBriefPanel } from "./ShareBriefPanel";

interface CollaborationDashboardProps {
  projectId: string;
  analysisId?: string;
}

function approvalBadgeVariant(
  status: ApprovalStatus
): "confirmed" | "missing" | "unclear" {
  if (status === "Approved") return "confirmed";
  if (status === "Rejected") return "missing";
  return "unclear";
}

export function CollaborationDashboard({
  projectId,
  analysisId,
}: CollaborationDashboardProps) {
  const cacheKey = `collab:${projectId}:${analysisId ?? "latest"}`;
  const persisted = readPersistedPageCache<CollaborationSummaryDTO>(cacheKey);
  const cachedSummary =
    getWorkspaceCache<CollaborationSummaryDTO>(cacheKey) ??
    persisted?.value ??
    null;
  const [summary, setSummary] = React.useState<CollaborationSummaryDTO | null>(
    cachedSummary
  );
  const [loading, setLoading] = React.useState(!cachedSummary);
  const showSkeleton = useDelayedSkeleton(loading, 150);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const fetchSummaryData = React.useCallback(async () => {
    const qs = new URLSearchParams({ projectId });
    if (analysisId) qs.set("analysisId", analysisId);
    const res = await fetch(`/api/share?${qs.toString()}`);
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(
        json?.error?.message || "Failed to load collaboration data."
      );
    }
    const loaded = json.data.summary as CollaborationSummaryDTO;
    setWorkspaceCache(cacheKey, loaded);
    setWorkspaceCache(`${cacheKey}:at`, Date.now());
    writePersistedPageCache(cacheKey, loaded);
    return loaded;
  }, [projectId, analysisId, cacheKey]);

  const handleRefresh = React.useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const data = await fetchSummaryData();
      setSummary(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load collaboration data."
      );
    } finally {
      setRefreshing(false);
    }
  }, [fetchSummaryData]);

  React.useEffect(() => {
    const cachedAt = getWorkspaceCache<number>(`${cacheKey}:at`);
    if (
      getWorkspaceCache<CollaborationSummaryDTO>(cacheKey) &&
      cachedAt &&
      Date.now() - cachedAt < 20_000
    ) {
      return;
    }

    let active = true;
    fetchSummaryData()
      .then((data) => {
        if (active) {
          setSummary(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load collaboration data."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchSummaryData, cacheKey]);

  if (loading) {
    if (!showSkeleton) {
      return null;
    }
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-xl border border-[#E2E8F0] bg-white animate-pulse" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-[#E2E8F0] bg-white animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <Card className="border-red-200 bg-red-50/70">
        <CardContent className="p-6 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-red-900">
                Could not load collaboration summary
              </p>
              <p className="text-xs text-red-800">
                {error || "Collaboration data unavailable."}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleRefresh()}
          >
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!summary.analysisId) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-[#64748B]">
          Run an analysis first before sharing the brief or collecting client
          approvals.
        </CardContent>
      </Card>
    );
  }

  const { metrics } = summary;

  return (
    <div className="space-y-6">
      {/* Header & Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#1E293B]">
            Client Collaboration &amp; Approvals
          </h2>
          <p className="text-sm text-[#64748B]">
            Track shared brief access, client clarification answers, requirement
            approvals, and decision history.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
          />
          Refresh Activity
        </Button>
      </div>

      {/* Share Controls */}
      <ShareBriefPanel
        projectId={projectId}
        analysisId={summary.analysisId}
        initialSummary={summary}
        onUpdated={() => void handleRefresh()}
      />

      {/* Collaboration Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-medium text-[#64748B]">
              Total Requirements
            </p>
            <p className="text-2xl font-bold text-[#1E293B]">
              {metrics.totalRequirements}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-medium text-amber-700">
              Pending Approvals
            </p>
            <p className="text-2xl font-bold text-amber-700">
              {metrics.pendingApprovals}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-medium text-emerald-700">Approved</p>
            <p className="text-2xl font-bold text-emerald-700">
              {metrics.approvedRequirements}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-medium text-red-700">Rejected</p>
            <p className="text-2xl font-bold text-red-700">
              {metrics.rejectedRequirements}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-medium text-[#2563EB]">
              Answered Questions
            </p>
            <p className="text-2xl font-bold text-[#2563EB]">
              {metrics.answeredQuestions}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-medium text-[#64748B]">
              Pending Questions
            </p>
            <p className="text-2xl font-bold text-[#1E293B]">
              {metrics.pendingQuestions}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Requirement Approvals */}
      <Card>
        <CardHeader className="border-b border-[#E2E8F0] pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <CheckCircle2 className="h-4 w-4 text-[#2563EB]" />
            Requirement Approvals ({summary.requirements.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {summary.requirements.length === 0 ? (
            <p className="p-6 text-center text-sm text-[#64748B]">
              No requirements found in this analysis.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {summary.requirements.map((req) => (
                <div key={req.id} className="p-4 sm:p-5 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#1E293B]">
                          {req.title}
                        </span>
                        <Badge variant="outline">{req.category}</Badge>
                      </div>
                      <p className="text-xs text-[#64748B] leading-relaxed">
                        {req.description}
                      </p>
                    </div>
                    <Badge variant={approvalBadgeVariant(req.approvalStatus)}>
                      {req.approvalStatus === "Approved" && (
                        <CheckCircle2 className="h-3 w-3" />
                      )}
                      {req.approvalStatus === "Rejected" && (
                        <XCircle className="h-3 w-3" />
                      )}
                      {req.approvalStatus === "Pending" && (
                        <Clock className="h-3 w-3" />
                      )}
                      {req.approvalStatus}
                    </Badge>
                  </div>

                  {req.evidence?.quote && (
                    <p className="rounded-md border-l-2 border-[#2563EB] bg-[#F8FAFC] px-3 py-1.5 font-mono text-xs text-[#1E293B]">
                      &ldquo;{req.evidence.quote}&rdquo;
                    </p>
                  )}

                  {(req.comment || req.decidedAt) && (
                    <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs space-y-1">
                      {req.comment && (
                        <p className="text-[#1E293B]">
                          <span className="font-medium">Client comment:</span>{" "}
                          {req.comment}
                        </p>
                      )}
                      {req.decidedAt && (
                        <p className="text-[#64748B]">
                          Decision by {req.decisionMaker || "Client"} on{" "}
                          {new Date(req.decidedAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Client Clarification Responses */}
      <Card>
        <CardHeader className="border-b border-[#E2E8F0] pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="h-4 w-4 text-[#2563EB]" />
            Clarification Responses ({metrics.answeredQuestions}/
            {metrics.totalQuestions})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {summary.questions.length === 0 ? (
            <p className="p-6 text-center text-sm text-[#64748B]">
              No clarification questions were generated for this analysis.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {summary.questions.map((q, idx) => (
                <div key={q.id} className="p-4 sm:p-5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[#64748B]">
                        #{idx + 1}
                      </span>
                      <Badge variant="outline">{q.relatedRequirement}</Badge>
                    </div>
                    <Badge
                      variant={
                        q.status === "Answered" ? "confirmed" : "unclear"
                      }
                    >
                      {q.status === "Answered" ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <HelpCircle className="h-3 w-3" />
                      )}
                      {q.status}
                    </Badge>
                  </div>

                  <p className="text-sm font-medium text-[#1E293B]">
                    {q.question}
                  </p>
                  <p className="text-xs text-[#64748B]">{q.reason}</p>

                  {q.responseText ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 space-y-1">
                      <p className="text-xs font-semibold text-emerald-900">
                        Client Response ({q.responderName || "Client"})
                      </p>
                      <p className="text-sm text-[#1E293B] whitespace-pre-wrap">
                        {q.responseText}
                      </p>
                      {q.answeredAt && (
                        <p className="text-[11px] text-[#64748B]">
                          Submitted {new Date(q.answeredAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs italic text-[#64748B]">
                      Awaiting client response.
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Decision Records & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="border-b border-[#E2E8F0] pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-[#2563EB]" />
              Confirmed Decision History ({summary.decisionRecords.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {summary.decisionRecords.length === 0 ? (
              <p className="p-6 text-center text-sm text-[#64748B]">
                No approval or rejection decisions recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {summary.decisionRecords.map((rec) => (
                  <div key={rec.id} className="p-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#1E293B]">
                        {rec.requirementTitle}
                      </span>
                      <Badge variant={approvalBadgeVariant(rec.newStatus)}>
                        {rec.previousStatus} → {rec.newStatus}
                      </Badge>
                    </div>
                    {rec.comment && (
                      <p className="text-xs text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md px-2.5 py-1.5">
                        {rec.comment}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#64748B]">
                      <span>By: {rec.decisionMaker}</span>
                      <span>{new Date(rec.createdAt).toLocaleString()}</span>
                      <span className="font-mono">
                        Req: {rec.requirementId}
                      </span>
                      <span className="font-mono">
                        Project: {rec.projectId}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="border-b border-[#E2E8F0] pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-[#2563EB]" />
              Recent Client Activity
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {summary.recentActivity.length === 0 ? (
              <p className="p-6 text-center text-sm text-[#64748B]">
                No client activity recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {summary.recentActivity.map((item) => (
                  <div key={item.id} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#1E293B]">
                        {item.actor}
                      </span>
                      <span className="text-[11px] text-[#64748B]">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-[#1E293B]">{item.summary}</p>
                    {item.detail && (
                      <p className="text-xs text-[#64748B] line-clamp-2">
                        &ldquo;{item.detail}&rdquo;
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
