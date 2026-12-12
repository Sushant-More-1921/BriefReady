"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  HelpCircle,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { detectClientRequestLanguage } from "@/lib/intelligence/language";
import type {
  FindingStatus,
  VerificationSummary,
  VerifiedFinding,
} from "@/types/analysis";
import type { LanguageDetectionResult } from "@/types/intelligence";

interface AnalysisViewProps {
  projectOverview: string;
  findings: VerifiedFinding[];
  verificationSummary?: VerificationSummary;
  originalRequest?: string;
  languageAnalysis?: LanguageDetectionResult;
  isDemoMode?: boolean;
}

const STATUS_META: Record<
  FindingStatus,
  {
    label: string;
    subtitle: string;
    badgeVariant: "confirmed" | "unclear" | "missing";
    borderAccent: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  confirmed: {
    label: "Confirmed",
    subtitle: "Explicitly stated with verified source evidence.",
    badgeVariant: "confirmed",
    borderAccent: "border-l-emerald-500",
    icon: CheckCircle2,
  },
  unclear: {
    label: "Unclear",
    subtitle: "Mentioned in the request, but needs clarification.",
    badgeVariant: "unclear",
    borderAccent: "border-l-amber-500",
    icon: AlertTriangle,
  },
  missing: {
    label: "Missing",
    subtitle: "Important decisions omitted from the client request.",
    badgeVariant: "missing",
    borderAccent: "border-l-red-500",
    icon: HelpCircle,
  },
};

const CATEGORY_LABELS: Record<string, string> = {
  objective: "Objective",
  deliverable: "Deliverable",
  feature: "Feature",
  page: "Page",
  design: "Design",
  technical: "Technical",
  timeline: "Timeline",
  budget: "Budget",
  responsibility: "Responsibility",
  dependency: "Dependency",
  acceptance_criteria: "Acceptance Criteria",
};

function FindingItem({
  finding,
  isDemoMode = false,
}: {
  finding: VerifiedFinding;
  isDemoMode?: boolean;
}) {
  const meta = STATUS_META[finding.status];
  const isFlagged = !isDemoMode && finding.verification.status === "flagged";

  return (
    <div
      className={`rounded-lg border border-[#E2E8F0] border-l-4 ${meta.borderAccent} bg-white p-4 space-y-2.5`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h4 className="text-sm font-semibold text-[#1E293B]">
            {finding.title}
          </h4>
          <p className="text-sm text-[#64748B] leading-relaxed">
            {finding.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Badge variant="outline">
            {CATEGORY_LABELS[finding.category] || finding.category}
          </Badge>
          {isFlagged && (
            <Badge variant="flagged">
              <ShieldAlert className="h-3 w-3" />
              Needs Review
            </Badge>
          )}
        </div>
      </div>

      {finding.evidence?.quote ? (
        <div className="rounded-md border-l-2 border-[#2563EB] bg-[#F8FAFC] px-3 py-2">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#64748B]">
            <span>Source Quote</span>
            {finding.verification.matchedRange && (
              <span className="font-mono">
                chars {finding.verification.matchedRange.start}–
                {finding.verification.matchedRange.end}
              </span>
            )}
          </div>
          <p className="mt-0.5 font-mono text-xs text-[#1E293B]">
            &ldquo;{finding.evidence.quote}&rdquo;
          </p>
          {finding.translatedQuote &&
            finding.translatedQuote.trim().toLowerCase() !==
              finding.evidence.quote.trim().toLowerCase() && (
              <p className="mt-1 text-[11px] text-[#64748B]">
                <span className="font-medium">English Meaning:</span>{" "}
                {finding.translatedQuote}
              </p>
            )}
        </div>
      ) : (
        <p className="text-xs text-[#64748B]">
          Evidence: Not specified in original request
        </p>
      )}

      {finding.clarificationNote && (
        <p className="text-xs text-amber-800 bg-amber-50 rounded-md px-3 py-1.5">
          <span className="font-medium">Clarify:</span>{" "}
          {finding.clarificationNote}
        </p>
      )}

      {finding.importanceReason && (
        <p className="text-xs text-red-800 bg-red-50 rounded-md px-3 py-1.5">
          <span className="font-medium">Why it matters:</span>{" "}
          {finding.importanceReason}
        </p>
      )}

      {isFlagged && (
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-3 py-1.5">
          {finding.verification.reason}
        </p>
      )}
    </div>
  );
}

export function AnalysisView({
  projectOverview,
  findings,
  verificationSummary,
  originalRequest,
  languageAnalysis,
  isDemoMode = false,
}: AnalysisViewProps) {
  const [activeFilter, setActiveFilter] = React.useState<"all" | FindingStatus>(
    "all"
  );

  const detectedLanguage = React.useMemo(() => {
    if (languageAnalysis) return languageAnalysis;
    if (originalRequest) return detectClientRequestLanguage(originalRequest);
    return null;
  }, [languageAnalysis, originalRequest]);

  const confirmed = findings.filter((f) => f.status === "confirmed");
  const unclear = findings.filter((f) => f.status === "unclear");
  const missing = findings.filter((f) => f.status === "missing");
  const flaggedCount = findings.filter(
    (f) => f.verification.status === "flagged"
  ).length;

  const groups: Array<{ status: FindingStatus; items: VerifiedFinding[] }> = [
    { status: "confirmed", items: confirmed },
    { status: "unclear", items: unclear },
    { status: "missing", items: missing },
  ];

  const visibleGroups =
    activeFilter === "all"
      ? groups
      : groups.filter((g) => g.status === activeFilter);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Requirement Overview</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              {detectedLanguage && (
                <Badge
                  variant={detectedLanguage.supported ? "info" : "flagged"}
                >
                  <Globe className="h-3 w-3" />
                  {detectedLanguage.detectedLanguage}
                </Badge>
              )}
              {!isDemoMode && flaggedCount > 0 ? (
                <Badge variant="flagged">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {flaggedCount} Flagged for Review
                </Badge>
              ) : (
                <Badge variant="confirmed">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Quotes Verified
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {detectedLanguage && !detectedLanguage.supported && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {detectedLanguage.warningMessage ||
                "Input language could not be confidently identified as English, Hindi, or Marathi. Original text is preserved."}
            </p>
          )}
          <p className="text-sm leading-relaxed text-[#1E293B]">
            {projectOverview}
          </p>
          {!isDemoMode &&
            verificationSummary &&
            verificationSummary.downgradedCount > 0 && (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {verificationSummary.downgradedCount} unverified finding
                {verificationSummary.downgradedCount === 1 ? " was" : "s were"}{" "}
                downgraded from Confirmed to Unclear because no matching quote
                was found in the original request.
              </p>
            )}
        </CardContent>
      </Card>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "all" as const, label: "All Findings", count: findings.length },
          {
            key: "confirmed" as const,
            label: "Confirmed",
            count: confirmed.length,
          },
          { key: "unclear" as const, label: "Unclear", count: unclear.length },
          { key: "missing" as const, label: "Missing", count: missing.length },
        ].map((tab) => {
          const isSelected = activeFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveFilter(tab.key)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                isSelected
                  ? "border-[#2563EB] bg-blue-50 text-[#2563EB]"
                  : "border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#1E293B]"
              }`}
            >
              <span>{tab.label}</span>
              <span className="rounded bg-white px-1.5 py-0.5 text-xs font-semibold text-[#1E293B] border border-[#E2E8F0]">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Grouped Sections */}
      <div className="space-y-6">
        {visibleGroups.map(({ status, items }) => {
          const meta = STATUS_META[status];
          const Icon = meta.icon;
          return (
            <section key={status} className="space-y-3">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                <div className="flex items-center gap-2">
                  <Badge variant={meta.badgeVariant}>
                    <Icon className="h-3.5 w-3.5" />
                    {meta.label} ({items.length})
                  </Badge>
                  <span className="text-xs text-[#64748B] hidden sm:inline">
                    {meta.subtitle}
                  </span>
                </div>
              </div>

              {items.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#E2E8F0] bg-white px-4 py-6 text-center text-sm text-[#64748B]">
                  No {meta.label.toLowerCase()} findings in this analysis.
                </p>
              ) : (
                <div className="space-y-3">
                  {items.map((finding) => (
                    <FindingItem
                      key={finding.id}
                      finding={finding}
                      isDemoMode={isDemoMode}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
