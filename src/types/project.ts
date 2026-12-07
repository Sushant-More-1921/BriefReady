import type {
  ClarificationQuestion,
  ProjectBrief,
  VerificationSummary,
  VerifiedFinding,
} from "./analysis";

export interface ChecklistItemDTO {
  id: string;
  projectId: string;
  title: string;
  description: string;
  completed: boolean;
  sourceFindingId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnalysisDTO {
  id: string;
  projectId: string;
  version: number;
  projectOverview: string;
  findings: VerifiedFinding[];
  questions: ClarificationQuestion[];
  brief: ProjectBrief;
  verificationSummary?: VerificationSummary;
  modelUsed?: string;
  createdAt: string;
}

export interface ProjectSummaryDTO {
  id: string;
  name: string;
  originalRequest: string;
  createdAt: string;
  updatedAt: string;
  latestAnalysisVersion: number | null;
  counts: {
    confirmed: number;
    unclear: number;
    missing: number;
    flagged: number;
    questions: number;
    checklistTotal: number;
    checklistCompleted: number;
  };
}

export interface ProjectDetailDTO {
  id: string;
  userId: string;
  name: string;
  originalRequest: string;
  createdAt: string;
  updatedAt: string;
  analyses: AnalysisDTO[];
  latestAnalysis: AnalysisDTO | null;
  checklistItems: ChecklistItemDTO[];
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
