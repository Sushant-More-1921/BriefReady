"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  History,
  Loader2,
  MessageSquare,
  Send,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input, Textarea } from "@/components/ui/input";
import type {
  ApprovalStatus,
  CollaborationQuestionItem,
  CollaborationRequirementItem,
  DecisionRecordDTO,
  SharedBriefClientViewDTO,
} from "@/types/collaboration";

interface ClientShareViewProps {
  token: string;
}

type ClientTab =
  | "all"
  | "brief"
  | "requirements"
  | "questions"
  | "deliverables"
  | "decisions";

function approvalBadgeVariant(
  status: ApprovalStatus
): "confirmed" | "missing" | "unclear" {
  if (status === "Approved") return "confirmed";
  if (status === "Rejected") return "missing";
  return "unclear";
}

function BriefListBlock({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
        {title}
      </h4>
      {items.length === 0 ? (
        <p className="text-sm text-[#64748B]">None specified</p>
      ) : (
        <ul className="space-y-1">
          {items.map((item, idx) => (
            <li
              key={`${title}-${idx}`}
              className="flex items-start gap-2 text-sm text-[#1E293B]"
            >
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2563EB]" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ClientShareView({ token }: ClientShareViewProps) {
  const [data, setData] = React.useState<SharedBriefClientViewDTO | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<{
    code?: string;
    message: string;
  } | null>(null);
  const [activeTab, setActiveTab] = React.useState<ClientTab>("all");
  const [clientName, setClientName] = React.useState("Client");

  // Clarification response drafts & submission state
  const [responseDrafts, setResponseDrafts] = React.useState<
    Record<string, string>
  >({});
  const [editingQuestionIds, setEditingQuestionIds] = React.useState<
    Record<string, boolean>
  >({});
  const [submittingQuestionId, setSubmittingQuestionId] = React.useState<
    string | null
  >(null);
  const [questionFeedback, setQuestionFeedback] = React.useState<
    Record<string, { type: "success" | "error"; text: string }>
  >({});

  // Requirement approval / rejection state
  const [submittingReqId, setSubmittingReqId] = React.useState<string | null>(
    null
  );
  const [reqFeedback, setReqFeedback] = React.useState<
    Record<string, { type: "success" | "error"; text: string }>
  >({});
  const [rejectTarget, setRejectTarget] =
    React.useState<CollaborationRequirementItem | null>(null);
  const [rejectComment, setRejectComment] = React.useState("");

  const loadSharedBrief = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/share/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError({
          code: json?.error?.code,
          message:
            json?.error?.message ||
            "This shared brief link is invalid or unavailable.",
        });
        return;
      }

      const payload = json.data.sharedBrief as SharedBriefClientViewDTO;
      setData(payload);

      const initialDrafts: Record<string, string> = {};
      for (const q of payload.questions) {
        if (q.responseText) {
          initialDrafts[q.id] = q.responseText;
        }
      }
      setResponseDrafts(initialDrafts);
    } catch {
      setError({
        message: "Unable to load shared project brief. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  React.useEffect(() => {
    void loadSharedBrief();
  }, [loadSharedBrief]);

  const handleSubmitQuestion = async (question: CollaborationQuestionItem) => {
    const draft = (responseDrafts[question.id] ?? "").trim();
    if (!draft) {
      setQuestionFeedback((prev) => ({
        ...prev,
        [question.id]: {
          type: "error",
          text: "Please enter an answer before submitting.",
        },
      }));
      return;
    }

    setSubmittingQuestionId(question.id);
    setQuestionFeedback((prev) => {
      const next = { ...prev };
      delete next[question.id];
      return next;
    });

    try {
      const res = await fetch("/api/client-response", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          questionId: question.id,
          responseText: draft,
          responderName: clientName.trim() || "Client",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(
          json?.error?.message || "Failed to submit clarification response."
        );
      }

      const saved = json.data.response as {
        questionId: string;
        responseText: string;
        responderName: string;
        updatedAt: string;
      };

      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          questions: prev.questions.map((q) =>
            q.id === saved.questionId
              ? {
                  ...q,
                  status: "Answered",
                  responseText: saved.responseText,
                  responderName: saved.responderName,
                  answeredAt: saved.updatedAt,
                }
              : q
          ),
        };
      });
      setEditingQuestionIds((prev) => ({ ...prev, [question.id]: false }));
      setQuestionFeedback((prev) => ({
        ...prev,
        [question.id]: {
          type: "success",
          text: "Your response has been saved.",
        },
      }));
    } catch (err) {
      setQuestionFeedback((prev) => ({
        ...prev,
        [question.id]: {
          type: "error",
          text:
            err instanceof Error
              ? err.message
              : "Failed to submit clarification response.",
        },
      }));
    } finally {
      setSubmittingQuestionId(null);
    }
  };

  const handleSubmitDecision = async (
    req: CollaborationRequirementItem,
    decision: "Approved" | "Rejected",
    comment?: string
  ) => {
    setSubmittingReqId(req.id);
    setReqFeedback((prev) => {
      const next = { ...prev };
      delete next[req.id];
      return next;
    });

    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          requirementId: req.id,
          decision,
          comment: comment?.trim() ? comment.trim() : null,
          decisionMaker: clientName.trim() || "Client",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed to save decision.");
      }

      const approval = json.data.approval as {
        requirementId: string;
        status: ApprovalStatus;
        comment: string | null;
        decisionMaker: string;
        decidedAt: string | null;
      };
      const decisionRecord = json.data.decisionRecord as DecisionRecordDTO;

      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          requirements: prev.requirements.map((item) =>
            item.id === approval.requirementId
              ? {
                  ...item,
                  approvalStatus: approval.status,
                  comment: approval.comment,
                  decisionMaker: approval.decisionMaker,
                  decidedAt: approval.decidedAt,
                }
              : item
          ),
          decisionHistory: [decisionRecord, ...prev.decisionHistory],
        };
      });

      setReqFeedback((prev) => ({
        ...prev,
        [req.id]: {
          type: "success",
          text: `Requirement marked as ${decision}.`,
        },
      }));

      if (decision === "Rejected") {
        setRejectTarget(null);
        setRejectComment("");
      }
    } catch (err) {
      setReqFeedback((prev) => ({
        ...prev,
        [req.id]: {
          type: "error",
          text:
            err instanceof Error ? err.message : "Failed to save decision.",
        },
      }));
      if (decision === "Rejected") {
        setRejectTarget(null);
      }
    } finally {
      setSubmittingReqId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 space-y-4">
        <div className="h-28 rounded-xl border border-[#E2E8F0] bg-white animate-pulse" />
        <div className="h-64 rounded-xl border border-[#E2E8F0] bg-white animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    const isRevokedOrExpired =
      error?.code === "SHARE_TOKEN_REVOKED" ||
      error?.code === "SHARE_TOKEN_EXPIRED";

    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <Card className="border-red-200 bg-red-50/70">
          <CardContent className="p-6 flex items-start gap-3">
            {isRevokedOrExpired ? (
              <ShieldAlert className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <p className="text-base font-semibold text-red-900">
                {error?.code === "SHARE_TOKEN_REVOKED"
                  ? "Sharing Link Revoked"
                  : error?.code === "SHARE_TOKEN_EXPIRED"
                    ? "Sharing Link Expired"
                    : "Shared Brief Unavailable"}
              </p>
              <p className="text-sm text-red-800">
                {error?.message ||
                  "This sharing link is invalid, expired, or has been revoked. Please contact the project owner for a new link."}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const approvedCount = data.requirements.filter(
    (r) => r.approvalStatus === "Approved"
  ).length;
  const rejectedCount = data.requirements.filter(
    (r) => r.approvalStatus === "Rejected"
  ).length;
  const pendingReqCount =
    data.requirements.length - approvedCount - rejectedCount;
  const answeredCount = data.questions.filter(
    (q) => q.status === "Answered"
  ).length;

  const showSection = (section: Exclude<ClientTab, "all">) =>
    activeTab === "all" || activeTab === section;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 space-y-6">
      {/* Header Summary */}
      <Card>
        <CardContent className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-[#1E293B]">
                  {data.projectName}
                </h1>
                <Badge variant="info">v{data.analysisVersion}</Badge>
              </div>
              <p className="text-sm text-[#64748B]">
                Review the project brief, answer clarification questions, and
                approve or reject individual requirements.
              </p>
              <p className="text-xs text-[#64748B]">
                Shared {new Date(data.createdAt).toLocaleString()}
                {data.expiresAt
                  ? ` · Expires ${new Date(data.expiresAt).toLocaleString()}`
                  : ""}
              </p>
            </div>

            <div className="w-full sm:w-56 space-y-1">
              <label
                htmlFor="client-reviewer-name"
                className="text-xs font-medium text-[#64748B]"
              >
                Your Name (for decision records)
              </label>
              <Input
                id="client-reviewer-name"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Client"
                maxLength={100}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Badge variant="confirmed">{approvedCount} Approved</Badge>
            <Badge variant="missing">{rejectedCount} Rejected</Badge>
            <Badge variant="unclear">{pendingReqCount} Pending Approval</Badge>
            <Badge variant="info">
              {answeredCount}/{data.questions.length} Questions Answered
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* Section Filter Bar */}
      <nav className="flex gap-1 overflow-x-auto border-b border-[#E2E8F0]">
        {[
          { key: "all" as const, label: "All Sections" },
          { key: "brief" as const, label: "Project Brief" },
          {
            key: "requirements" as const,
            label: `Requirements (${data.requirements.length})`,
          },
          {
            key: "questions" as const,
            label: `Questions (${data.questions.length})`,
          },
          {
            key: "deliverables" as const,
            label: `Deliverables (${data.deliverables.length})`,
          },
          {
            key: "decisions" as const,
            label: `Decision History (${data.decisionHistory.length})`,
          },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                isActive
                  ? "border-[#2563EB] text-[#2563EB]"
                  : "border-transparent text-[#64748B] hover:text-[#1E293B]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* 1. Project Brief */}
      {showSection("brief") && (
        <Card>
          <CardHeader className="border-b border-[#E2E8F0] pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4 text-[#2563EB]" />
              Project Brief
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 sm:p-6 space-y-5">
            <p className="rounded-lg border border-blue-200 bg-blue-50/60 px-3.5 py-2.5 text-xs text-blue-900">
              {data.brief.disclaimer}
            </p>

            <div className="space-y-1">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Project Overview
              </h4>
              <p className="text-sm leading-relaxed text-[#1E293B]">
                {data.brief.projectOverview}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Timeline
                </p>
                <p className="text-sm text-[#1E293B]">{data.brief.timeline}</p>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Budget
                </p>
                <p className="text-sm text-[#1E293B]">{data.brief.budget}</p>
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <BriefListBlock title="Objectives" items={data.brief.objectives} />
              <BriefListBlock
                title="Confirmed Scope"
                items={data.brief.confirmedScope}
              />
              <BriefListBlock
                title="Deliverables"
                items={data.brief.deliverables}
              />
              <BriefListBlock
                title="Technical Requirements"
                items={data.brief.technicalRequirements}
              />
              <BriefListBlock
                title="Responsibilities"
                items={data.brief.responsibilities}
              />
              <BriefListBlock
                title="Dependencies"
                items={data.brief.dependencies}
              />
              <BriefListBlock
                title="Acceptance Criteria"
                items={data.brief.acceptanceCriteria}
              />
              <BriefListBlock
                title="Unresolved Decisions"
                items={data.brief.unresolvedDecisions}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* 2. Requirements Approval */}
      {showSection("requirements") && (
        <Card>
          <CardHeader className="border-b border-[#E2E8F0] pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-4 w-4 text-[#2563EB]" />
              Requirement Review &amp; Approvals ({data.requirements.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {data.requirements.length === 0 ? (
              <p className="p-6 text-center text-sm text-[#64748B]">
                No requirements available for review.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {data.requirements.map((req) => {
                  const isSubmitting = submittingReqId === req.id;
                  const feedback = reqFeedback[req.id];
                  return (
                    <div key={req.id} className="p-4 sm:p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 max-w-3xl">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-[#1E293B]">
                              {req.title}
                            </h3>
                            <Badge variant="outline">{req.category}</Badge>
                            <Badge
                              variant={
                                req.findingStatus === "confirmed"
                                  ? "confirmed"
                                  : req.findingStatus === "unclear"
                                    ? "unclear"
                                    : "missing"
                              }
                            >
                              {req.findingStatus}
                            </Badge>
                          </div>
                          <p className="text-sm text-[#64748B] leading-relaxed">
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

                      {req.evidence?.quote ? (
                        <div className="rounded-md border-l-2 border-[#2563EB] bg-[#F8FAFC] px-3 py-2">
                          <span className="text-[11px] font-medium text-[#64748B]">
                            Original Source Evidence
                          </span>
                          <p className="mt-0.5 font-mono text-xs text-[#1E293B]">
                            &ldquo;{req.evidence.quote}&rdquo;
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-[#64748B]">
                          Source evidence: Not specified in original request
                        </p>
                      )}

                      {req.comment && (
                        <p className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#1E293B]">
                          <span className="font-medium">Comment:</span>{" "}
                          {req.comment}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[#64748B]">
                          {req.decidedAt
                            ? `Updated by ${req.decisionMaker || "Client"} on ${new Date(
                                req.decidedAt
                              ).toLocaleString()}`
                            : "Awaiting your explicit approval or rejection"}
                        </span>

                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant={
                              req.approvalStatus === "Approved"
                                ? "primary"
                                : "outline"
                            }
                            size="sm"
                            disabled={isSubmitting}
                            onClick={() =>
                              void handleSubmitDecision(req, "Approved")
                            }
                          >
                            {isSubmitting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ThumbsUp className="h-3.5 w-3.5" />
                            )}
                            Approve
                          </Button>
                          <Button
                            type="button"
                            variant={
                              req.approvalStatus === "Rejected"
                                ? "destructive"
                                : "outline"
                            }
                            size="sm"
                            disabled={isSubmitting}
                            onClick={() => {
                              setRejectTarget(req);
                              setRejectComment("");
                            }}
                          >
                            <ThumbsDown className="h-3.5 w-3.5" />
                            Reject
                          </Button>
                        </div>
                      </div>

                      {feedback && (
                        <p
                          className={`rounded-md border px-3 py-1.5 text-xs ${
                            feedback.type === "success"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-red-200 bg-red-50 text-red-800"
                          }`}
                        >
                          {feedback.text}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* 3. Clarification Questions */}
      {showSection("questions") && (
        <Card>
          <CardHeader className="border-b border-[#E2E8F0] pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-4 w-4 text-[#2563EB]" />
              Clarification Questions ({answeredCount}/{data.questions.length}{" "}
              Answered)
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {data.questions.length === 0 ? (
              <p className="p-6 text-center text-sm text-[#64748B]">
                No clarification questions require your input.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {data.questions.map((q, idx) => {
                  const isEditing =
                    q.status === "Pending" || editingQuestionIds[q.id];
                  const isSubmitting = submittingQuestionId === q.id;
                  const feedback = questionFeedback[q.id];

                  return (
                    <div key={q.id} className="p-4 sm:p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-[#64748B]">
                            #{idx + 1}
                          </span>
                          <Badge
                            variant={
                              q.priority === "high"
                                ? "missing"
                                : q.priority === "medium"
                                  ? "unclear"
                                  : "default"
                            }
                          >
                            {q.priority.charAt(0).toUpperCase() +
                              q.priority.slice(1)}{" "}
                            Priority
                          </Badge>
                          <span className="text-xs font-medium text-[#1E293B]">
                            {q.relatedRequirement}
                          </span>
                        </div>
                        <Badge
                          variant={
                            q.status === "Answered" ? "confirmed" : "unclear"
                          }
                        >
                          {q.status}
                        </Badge>
                      </div>

                      <p className="text-sm font-medium text-[#1E293B]">
                        {q.question}
                      </p>
                      <p className="text-xs text-[#64748B]">{q.reason}</p>

                      {q.status === "Answered" && !isEditing ? (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-emerald-900">
                              Your Response ({q.responderName || "Client"})
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setEditingQuestionIds((prev) => ({
                                  ...prev,
                                  [q.id]: true,
                                }))
                              }
                            >
                              Edit Response
                            </Button>
                          </div>
                          <p className="text-sm text-[#1E293B] whitespace-pre-wrap">
                            {q.responseText}
                          </p>
                          {q.answeredAt && (
                            <p className="text-[11px] text-[#64748B]">
                              Saved {new Date(q.answeredAt).toLocaleString()}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <Textarea
                            rows={3}
                            placeholder="Write your clarification answer..."
                            value={responseDrafts[q.id] ?? ""}
                            onChange={(e) =>
                              setResponseDrafts((prev) => ({
                                ...prev,
                                [q.id]: e.target.value,
                              }))
                            }
                            disabled={isSubmitting}
                          />
                          <div className="flex justify-end gap-2">
                            {q.status === "Answered" && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isSubmitting}
                                onClick={() => {
                                  setResponseDrafts((prev) => ({
                                    ...prev,
                                    [q.id]: q.responseText ?? "",
                                  }));
                                  setEditingQuestionIds((prev) => ({
                                    ...prev,
                                    [q.id]: false,
                                  }));
                                }}
                              >
                                Cancel
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              disabled={isSubmitting}
                              onClick={() => void handleSubmitQuestion(q)}
                            >
                              {isSubmitting ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  Saving...
                                </>
                              ) : (
                                <>
                                  <Send className="h-3.5 w-3.5" />
                                  Submit Response
                                </>
                              )}
                            </Button>
                          </div>
                        </div>
                      )}

                      {feedback && (
                        <p
                          className={`rounded-md border px-3 py-1.5 text-xs ${
                            feedback.type === "success"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-red-200 bg-red-50 text-red-800"
                          }`}
                        >
                          {feedback.text}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* 4. Deliverables */}
      {showSection("deliverables") && (
        <Card>
          <CardHeader className="border-b border-[#E2E8F0] pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardCheck className="h-4 w-4 text-[#2563EB]" />
              Deliverables Checklist ({data.deliverables.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {data.deliverables.length === 0 ? (
              <p className="p-6 text-center text-sm text-[#64748B]">
                No deliverable items listed yet.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {data.deliverables.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 p-4"
                  >
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-[#1E293B]">
                        {item.title}
                      </p>
                      {item.description && (
                        <p className="text-xs text-[#64748B]">
                          {item.description}
                        </p>
                      )}
                    </div>
                    <Badge variant={item.completed ? "confirmed" : "default"}>
                      {item.completed ? "Completed" : "Planned"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* 5. Decision History */}
      {showSection("decisions") && (
        <Card>
          <CardHeader className="border-b border-[#E2E8F0] pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-[#2563EB]" />
              Decision History ({data.decisionHistory.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {data.decisionHistory.length === 0 ? (
              <p className="p-6 text-center text-sm text-[#64748B]">
                No requirement decisions recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {data.decisionHistory.map((rec) => (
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
                    <p className="text-[11px] text-[#64748B]">
                      By {rec.decisionMaker} ·{" "}
                      {new Date(rec.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Reject Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(rejectTarget)}
        title={`Reject "${rejectTarget?.title ?? ""}"?`}
        description="Rejecting this requirement will record your decision in the project history. You can optionally add a comment explaining why or what needs to change."
        confirmLabel="Confirm Rejection"
        confirmVariant="destructive"
        busy={Boolean(rejectTarget && submittingReqId === rejectTarget.id)}
        onConfirm={() => {
          if (rejectTarget) {
            void handleSubmitDecision(rejectTarget, "Rejected", rejectComment);
          }
        }}
        onCancel={() => {
          setRejectTarget(null);
          setRejectComment("");
        }}
      >
        <div className="space-y-1.5">
          <label
            htmlFor="reject-comment-input"
            className="text-xs font-medium text-[#64748B]"
          >
            Rejection comment (optional)
          </label>
          <Textarea
            id="reject-comment-input"
            rows={3}
            value={rejectComment}
            onChange={(e) => setRejectComment(e.target.value)}
            placeholder="Explain why this requirement is rejected or what should be revised..."
            maxLength={2000}
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
