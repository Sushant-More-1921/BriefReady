"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  FolderKanban,
  Loader2,
  UploadCloud,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { invalidateWorkspaceCache } from "@/lib/cache/workspace-cache";
import { markGuestProjectsAsMigrated } from "@/lib/guest/storage";
import type { ProjectDetailDTO } from "@/types/project";

interface MigrationResponseData {
  importedCount: number;
  skippedDuplicateCount: number;
  failedCount: number;
  imported: Array<{
    sourceId: string;
    projectId: string;
    name: string;
    status: "imported" | "skipped_duplicate";
  }>;
  failed: Array<{
    sourceId: string;
    name: string;
    reason: string;
  }>;
}

interface MigrationDialogProps {
  open: boolean;
  projects: ProjectDetailDTO[];
  onCompleted: () => void;
  onNotNow: () => void;
}

export function MigrationDialog({
  open,
  projects,
  onCompleted,
  onNotNow,
}: MigrationDialogProps) {
  const [migrating, setMigrating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<MigrationResponseData | null>(null);

  if (!open) return null;

  const handleImport = async () => {
    setMigrating(true);
    setError(null);

    try {
      const payloadProjects = projects.map((p) => ({
        id: p.id,
        name: p.name,
        originalRequest: p.originalRequest,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        analyses: (p.analyses ?? []).map((a) => ({
          id: a.id,
          version: a.version,
          projectOverview: a.projectOverview,
          findings: a.findings,
          questions: a.questions,
          brief: a.brief,
          verificationSummary: a.verificationSummary,
          modelUsed: a.modelUsed,
          createdAt: a.createdAt,
        })),
        checklistItems: (p.checklistItems ?? []).map((c) => ({
          id: c.id,
          title: c.title,
          description: c.description,
          completed: c.completed,
          sourceFindingId: c.sourceFindingId,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
        })),
      }));

      const res = await fetch("/api/projects/migrate-guest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projects: payloadProjects }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(
          json?.error?.message || "Failed to import local projects."
        );
      }

      const migration = json.data.migration as MigrationResponseData;
      setResult(migration);

      // Only mark projects that were verified imported or already present in DB
      const verifiedIds = migration.imported.map((item) => item.sourceId);
      if (verifiedIds.length > 0) {
        markGuestProjectsAsMigrated(verifiedIds);
        invalidateWorkspaceCache("dashboard:");
      }

      if (migration.failedCount === 0) {
        setTimeout(() => {
          onCompleted();
        }, 900);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network or server error during project migration."
      );
    } finally {
      setMigrating(false);
    }
  };

  const hasFailures = Boolean(result && result.failedCount > 0);
  const allSucceeded = Boolean(result && result.failedCount === 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-dialog-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-lg space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#2563EB]">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h3
                id="migration-dialog-title"
                className="text-base font-semibold text-[#1E293B]"
              >
                Your Projects Are Waiting!
              </h3>
              <p className="text-sm text-[#64748B]">
                You have {projects.length} project
                {projects.length === 1 ? "" : "s"} saved locally on this device.
                Would you like to add them to your BriefReady account so you can
                access them whenever you sign in?
              </p>
            </div>
          </div>

          {!migrating && !allSucceeded && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onNotNow}
              aria-label="Close migration dialog"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>

        {/* Local projects preview */}
        <div className="max-h-44 overflow-y-auto divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
          {projects.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <FolderKanban className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                <span className="truncate font-medium text-[#1E293B]">
                  {p.name}
                </span>
              </div>
              <span className="text-[11px] text-[#64748B] shrink-0">
                {p.analyses.length} version{p.analyses.length === 1 ? "" : "s"}
              </span>
            </div>
          ))}
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {allSucceeded && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Your projects have been successfully imported into your BriefReady
              account!
            </span>
          </div>
        )}

        {hasFailures && result && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 space-y-1">
            <p className="font-semibold">
              {result.importedCount} imported, {result.failedCount} failed:
            </p>
            {result.failed.map((f) => (
              <p key={f.sourceId}>
                • {f.name}: {f.reason}
              </p>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          {!allSucceeded && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={migrating}
              onClick={onNotNow}
            >
              Not Now
            </Button>
          )}
          {!allSucceeded ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={migrating}
              onClick={() => void handleImport()}
            >
              {migrating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Importing Projects...
                </>
              ) : hasFailures ? (
                "Retry Failed Import"
              ) : (
                "Import My Projects"
              )}
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onCompleted}
            >
              Continue to Dashboard
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
