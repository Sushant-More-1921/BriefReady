export type ConflictSeverity = "Low" | "Medium" | "High";
export type ConflictStatus =
  | "Detected"
  | "Under Review"
  | "Resolved"
  | "Unresolved";

export type RiskLevel = "Low" | "Medium" | "High";
export type RiskStatus = "Open" | "In Progress" | "Resolved";
export type DoDItemStatus = "Pending" | "Completed";

export interface LanguageDetectionResult {
  detectedLanguage: string;
  primaryLanguage: "English" | "Hindi" | "Marathi" | "Unsupported";
  secondaryLanguage: "English" | "Hindi" | "Marathi" | null;
  isMixedLanguage: boolean;
  supported: boolean;
  confidence: "high" | "medium" | "low";
  analysisStatus: string;
  warningMessage: string | null;
}

export interface LanguageAnalysisDTO extends LanguageDetectionResult {
  id: string;
  projectId: string;
  analysisId: string | null;
  createdAt: string;
}

export interface RequirementConflictDTO {
  id: string;
  projectId: string;
  analysisId: string | null;
  requirementAId: string;
  requirementATitle: string;
  requirementAQuote: string | null;
  requirementBId: string;
  requirementBTitle: string;
  requirementBQuote: string | null;
  explanation: string;
  severity: ConflictSeverity;
  clarificationQuestion: string;
  status: ConflictStatus;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRiskDTO {
  id: string;
  projectId: string;
  analysisId: string | null;
  title: string;
  description: string;
  relatedFindingId: string | null;
  relatedRequirement: string;
  evidenceOrReason: string;
  riskLevel: RiskLevel;
  mitigation: string;
  status: RiskStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DoDItemDTO {
  id: string;
  definitionOfDoneId: string;
  projectId: string;
  sourceFindingId: string | null;
  relatedRequirement: string;
  criterion: string;
  needsClarification: boolean;
  status: DoDItemStatus;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface DefinitionOfDoneDTO {
  id: string;
  projectId: string;
  analysisId: string | null;
  title: string;
  summary: string;
  items: DoDItemDTO[];
  metrics: {
    total: number;
    completed: number;
    pending: number;
    percentage: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface IntelligenceSummaryDTO {
  projectId: string;
  projectName: string;
  analysisId: string | null;
  analysisVersion: number | null;
  needsGeneration: boolean;
  languageAnalysis: LanguageAnalysisDTO | null;
  conflicts: RequirementConflictDTO[];
  conflictMetrics: {
    total: number;
    detected: number;
    underReview: number;
    resolved: number;
    unresolved: number;
  };
  risks: ProjectRiskDTO[];
  riskMetrics: {
    total: number;
    low: number;
    medium: number;
    high: number;
    open: number;
    inProgress: number;
    resolved: number;
  };
  definitionOfDone: DefinitionOfDoneDTO | null;
}
