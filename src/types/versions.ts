import type { ProjectBrief, VerifiedFinding } from "./analysis";

export type ComparisonStatus =
  | "Added"
  | "Removed"
  | "Modified"
  | "Unchanged"
  | "Needs Review";

export type ScopeClassification =
  | "Scope Change"
  | "Minor Wording"
  | "Clarification"
  | "Ambiguous Review";

export type ScopeImpactType =
  | "Adds Work"
  | "Removes Work"
  | "Changes Deliverable"
  | "No Scope Impact"
  | "Needs Review";

export type ScopeReviewStatus =
  | "Pending Review"
  | "Reviewed"
  | "No Action Needed";

export interface RequirementDiffItem {
  id: string;
  previousFindingId: string | null;
  currentFindingId: string | null;
  title: string;
  category: string;
  status: ComparisonStatus;
  classification: ScopeClassification;
  impactType: ScopeImpactType;
  previousRequirement: string | null;
  updatedRequirement: string | null;
  explanation: string;
  previousQuote: string | null;
  updatedQuote: string | null;
  previousQuoteVerified: boolean;
  updatedQuoteVerified: boolean;
  affectedDeliverables: string[];
  needsOwnerReview: boolean;
  explicitlyRemoved: boolean;
}

export interface RequestVersionDTO {
  id: string;
  projectId: string;
  analysisId: string | null;
  versionNumber: number;
  requestText: string;
  projectOverview: string;
  structuredRequirements: VerifiedFinding[];
  submittedByUserId: string | null;
  submittedByEmail: string | null;
  createdAt: string;
}

export interface BriefVersionDTO {
  id: string;
  projectId: string;
  requestVersionId: string;
  requestVersionNumber?: number;
  analysisId: string | null;
  versionNumber: number;
  briefData: ProjectBrief;
  changeNote: string;
  createdByUserId: string | null;
  createdAt: string;
}

export interface ScopeChangeDTO {
  id: string;
  projectId: string;
  comparisonId: string;
  previousVersionId: string;
  currentVersionId: string;
  changeType: Exclude<ComparisonStatus, "Unchanged">;
  classification: ScopeClassification;
  impactType: ScopeImpactType;
  requirementId: string;
  requirementTitle: string;
  previousRequirement: string | null;
  updatedRequirement: string | null;
  explanation: string;
  previousQuote: string | null;
  updatedQuote: string | null;
  quoteVersion: number | null;
  affectedDeliverables: string[];
  needsOwnerReview: boolean;
  reviewStatus: ScopeReviewStatus;
  createdAt: string;
}

export interface VersionComparisonDTO {
  id: string;
  projectId: string;
  previousVersionId: string;
  currentVersionId: string;
  previousVersionNumber?: number;
  currentVersionNumber?: number;
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  unchangedCount: number;
  needsReviewCount: number;
  scopeImpactCount: number;
  affectedDeliverables: string[];
  summaryText: string;
  comparisonItems: RequirementDiffItem[];
  scopeChanges: ScopeChangeDTO[];
  createdAt: string;
}

export interface BriefListDiff {
  field: string;
  label: string;
  added: string[];
  removed: string[];
  unchanged: string[];
  hasChanges: boolean;
}

export interface BriefScalarDiff {
  field: string;
  label: string;
  previousValue: string;
  currentValue: string;
  changed: boolean;
}

export interface BriefDiffDTO {
  previousBriefVersionId: string;
  currentBriefVersionId: string;
  previousVersionNumber: number;
  currentVersionNumber: number;
  scalarDiffs: BriefScalarDiff[];
  listDiffs: BriefListDiff[];
  totalChangedFields: number;
}

export interface VersionsWorkspaceDTO {
  projectId: string;
  projectName: string;
  latestVersionNumber: number;
  versions: RequestVersionDTO[];
  briefVersions: BriefVersionDTO[];
  comparisons: VersionComparisonDTO[];
  scopeChanges: ScopeChangeDTO[];
}
