import type { LanguageDetectionResult } from "./intelligence";

export type FindingCategory =
  | "objective"
  | "deliverable"
  | "feature"
  | "page"
  | "design"
  | "technical"
  | "timeline"
  | "budget"
  | "responsibility"
  | "dependency"
  | "acceptance_criteria";

export type FindingStatus = "confirmed" | "unclear" | "missing";

export type PriorityLevel = "high" | "medium" | "low";

export type VerificationStatus = "verified" | "flagged" | "not_applicable";

export type MatchType =
  | "exact"
  | "normalized"
  | "missing_evidence"
  | "not_found"
  | "not_applicable";

export interface FindingEvidence {
  quote: string;
}

export interface FindingVerification {
  status: VerificationStatus;
  verified: boolean;
  originalStatus: FindingStatus;
  reason: string;
  matchType: MatchType;
  matchedRange: {
    start: number;
    end: number;
  } | null;
}

export interface RawFinding {
  id: string;
  title: string;
  category: FindingCategory;
  status: FindingStatus;
  description: string;
  clarificationNote?: string | null;
  importanceReason?: string | null;
  evidence: FindingEvidence | null;
  translatedQuote?: string | null;
  priority: PriorityLevel;
}

export interface VerifiedFinding extends RawFinding {
  verification: FindingVerification;
}

export interface ClarificationQuestion {
  id: string;
  question: string;
  priority: PriorityLevel;
  relatedFindingId: string | null;
  relatedRequirement: string;
  reason: string;
}

export interface ProjectBrief {
  projectName: string;
  projectOverview: string;
  objectives: string[];
  confirmedScope: string[];
  deliverables: string[];
  technicalRequirements: string[];
  timeline: string;
  budget: string;
  responsibilities: string[];
  dependencies: string[];
  acceptanceCriteria: string[];
  unresolvedDecisions: string[];
  disclaimer: string;
}

export interface ChecklistDraftItem {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  sourceFindingId: string | null;
}

export interface RawAIAnalysisResponse {
  projectOverview: string;
  findings: RawFinding[];
  questions: Array<{
    id: string;
    question: string;
    priority: PriorityLevel;
    relatedFindingId: string | null;
    relatedRequirement?: string;
    reason?: string;
  }>;
}

export interface VerificationSummary {
  totalFindings: number;
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
  verifiedCount: number;
  flaggedCount: number;
  downgradedCount: number;
}

export interface ValidatedAnalysisResult {
  projectOverview: string;
  findings: VerifiedFinding[];
  questions: ClarificationQuestion[];
  brief: ProjectBrief;
  checklistDraft: ChecklistDraftItem[];
  verificationSummary: VerificationSummary;
  modelUsed: string;
  analyzedAt: string;
  languageAnalysis?: LanguageDetectionResult;
}
