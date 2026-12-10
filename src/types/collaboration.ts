import type {
  ClarificationQuestion,
  FindingCategory,
  FindingEvidence,
  FindingStatus,
  PriorityLevel,
  ProjectBrief,
} from "./analysis";

export type ApprovalStatus = "Pending" | "Approved" | "Rejected";
export type QuestionResponseStatus = "Pending" | "Answered";
export type ShareLinkStatus = "Active" | "Revoked" | "Expired" | "NotShared";

export interface SharedBriefDTO {
  id: string;
  projectId: string;
  analysisId: string;
  analysisVersion: number;
  status: Exclude<ShareLinkStatus, "NotShared">;
  isActive: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  sharePath: string | null;
}

export interface ClientResponseDTO {
  id: string;
  projectId: string;
  analysisId: string;
  sharedBriefId: string;
  questionId: string;
  questionText: string;
  relatedRequirement: string;
  status: QuestionResponseStatus;
  responseText: string;
  responderName: string;
  createdAt: string;
  updatedAt: string;
}

export interface RequirementApprovalDTO {
  id: string;
  projectId: string;
  analysisId: string;
  sharedBriefId: string;
  requirementId: string;
  requirementTitle: string;
  status: ApprovalStatus;
  comment: string | null;
  decisionMaker: string;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DecisionRecordDTO {
  id: string;
  projectId: string;
  analysisId: string;
  sharedBriefId: string;
  requirementId: string;
  requirementTitle: string;
  previousStatus: ApprovalStatus;
  newStatus: ApprovalStatus;
  decisionStatus: ApprovalStatus;
  comment: string | null;
  decisionMaker: string;
  createdAt: string;
}

export interface CollaborationRequirementItem {
  id: string;
  title: string;
  category: FindingCategory;
  findingStatus: FindingStatus;
  description: string;
  clarificationNote?: string | null;
  importanceReason?: string | null;
  evidence: FindingEvidence | null;
  priority: PriorityLevel;
  approvalStatus: ApprovalStatus;
  comment: string | null;
  decisionMaker: string | null;
  decidedAt: string | null;
}

export interface CollaborationQuestionItem {
  id: string;
  question: string;
  priority: PriorityLevel;
  relatedFindingId: string | null;
  relatedRequirement: string;
  reason: string;
  status: QuestionResponseStatus;
  responseText: string | null;
  responderName: string | null;
  answeredAt: string | null;
}

export interface CollaborationActivityItem {
  id: string;
  type: "response" | "decision";
  actor: string;
  summary: string;
  detail: string | null;
  createdAt: string;
}

export interface CollaborationMetrics {
  totalRequirements: number;
  pendingApprovals: number;
  approvedRequirements: number;
  rejectedRequirements: number;
  totalQuestions: number;
  answeredQuestions: number;
  pendingQuestions: number;
}

export interface CollaborationSummaryDTO {
  projectId: string;
  projectName: string;
  analysisId: string | null;
  analysisVersion: number | null;
  shareStatus: ShareLinkStatus;
  activeShare: SharedBriefDTO | null;
  shareHistory: SharedBriefDTO[];
  metrics: CollaborationMetrics;
  requirements: CollaborationRequirementItem[];
  questions: CollaborationQuestionItem[];
  clientResponses: ClientResponseDTO[];
  approvals: RequirementApprovalDTO[];
  decisionRecords: DecisionRecordDTO[];
  recentActivity: CollaborationActivityItem[];
}

export interface SharedDeliverableItem {
  id: string;
  title: string;
  description: string;
  completed: boolean;
}

export interface SharedBriefClientViewDTO {
  shareId: string;
  projectName: string;
  analysisVersion: number;
  expiresAt: string | null;
  createdAt: string;
  brief: ProjectBrief;
  requirements: CollaborationRequirementItem[];
  questions: CollaborationQuestionItem[];
  deliverables: SharedDeliverableItem[];
  decisionHistory: DecisionRecordDTO[];
}

export type { ClarificationQuestion };
