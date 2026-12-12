"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { AnalysisView } from "@/components/analysis/AnalysisView";
import { QuestionsView } from "@/components/analysis/QuestionsView";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import {
  getWorkspaceCache,
  invalidateWorkspaceCache,
  setWorkspaceCache,
} from "@/lib/cache/workspace-cache";
import { createGuestProject, setAppUsageMode } from "@/lib/guest/storage";
import {
  MAX_PROJECT_NAME_LENGTH,
  MAX_REQUEST_LENGTH,
  MIN_REQUEST_LENGTH,
  normalizeClientRequest,
} from "@/lib/validators/analysis.schema";
import type { ValidatedAnalysisResult } from "@/types/analysis";

export function NewProjectForm() {
  const router = useRouter();
  const [projectName, setProjectName] = React.useState("");
  const [originalRequest, setOriginalRequest] = React.useState("");
  const [submittingMode, setSubmittingMode] = React.useState<
    "save" | "preview" | null
  >(null);
  const [error, setError] = React.useState<string | null>(null);
  const [previewResult, setPreviewResult] =
    React.useState<ValidatedAnalysisResult | null>(null);
  const lastPreviewRef = React.useRef<{
    key: string;
    result: ValidatedAnalysisResult;
  } | null>(null);

  const trimmedName = projectName.trim();
  const trimmedRequest = originalRequest.trim();

  const validateForm = (): string | null => {
    if (trimmedName.length < 2 || trimmedName.length > MAX_PROJECT_NAME_LENGTH) {
      return `Project name must be between 2 and ${MAX_PROJECT_NAME_LENGTH} characters.`;
    }
    if (
      trimmedRequest.length < MIN_REQUEST_LENGTH ||
      trimmedRequest.length > MAX_REQUEST_LENGTH
    ) {
      return `Client request must be between ${MIN_REQUEST_LENGTH} and ${MAX_REQUEST_LENGTH} characters.`;
    }
    return null;
  };

  const handleAnalyzeAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmittingMode("save");
    setError(null);

    try {
      const cachedAuth = getWorkspaceCache<{ user: unknown | null }>(
        "auth:session"
      );

      const createAsGuest = async () => {
        setAppUsageMode("guest");
        const analyzeRes = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectName: trimmedName,
            originalRequest: trimmedRequest,
          }),
        });
        const analyzeJson = await analyzeRes.json();
        if (!analyzeRes.ok || !analyzeJson.success) {
          throw new Error(
            analyzeJson?.error?.message || "Failed to analyze client request."
          );
        }
        const guestProject = createGuestProject({
          name: trimmedName,
          originalRequest: trimmedRequest,
          analysis: analyzeJson.data as ValidatedAnalysisResult,
        });
        invalidateWorkspaceCache("dashboard:");
        setWorkspaceCache(`project:${guestProject.id}`, guestProject);
        router.push(`/dashboard/projects/${guestProject.id}`);
      };

      if (cachedAuth && cachedAuth.user === null) {
        await createAsGuest();
        return;
      }

      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectName: trimmedName,
          originalRequest: trimmedRequest,
          runAnalysis: true,
        }),
      });

      if (res.status === 401) {
        await createAsGuest();
        return;
      }

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(
          json?.error?.message || "Failed to analyze and save project."
        );
      }

      invalidateWorkspaceCache("dashboard:");
      setWorkspaceCache(`project:${json.data.project.id}`, json.data.project);
      router.push(`/dashboard/projects/${json.data.project.id}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create project."
      );
    } finally {
      setSubmittingMode(null);
    }
  };

  const handlePreviewOnly = async () => {
    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    const previewKey = `${trimmedName.toLowerCase()}::${normalizeClientRequest(trimmedRequest)}`;
    if (lastPreviewRef.current?.key === previewKey) {
      setError(null);
      setPreviewResult(lastPreviewRef.current.result);
      return;
    }

    setSubmittingMode("preview");
    setError(null);
    setPreviewResult(null);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectName: trimmedName,
          originalRequest: trimmedRequest,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(
          json?.error?.message || "Failed to run requirement analysis."
        );
      }
      lastPreviewRef.current = { key: previewKey, result: json.data };
      setPreviewResult(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
    } finally {
      setSubmittingMode(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 space-y-6">
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#64748B] hover:text-[#1E293B]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Projects
        </Link>
      </div>

      <Card>
        <CardHeader className="border-b border-[#E2E8F0]">
          <CardTitle className="text-xl">New Requirement Analysis</CardTitle>
          <p className="text-sm text-[#64748B]">
            Paste the original client message below. It will be preserved
            verbatim for evidence verification.
          </p>
        </CardHeader>

        <CardContent className="pt-6">
          <form onSubmit={handleAnalyzeAndSave} className="space-y-5">
            <div className="space-y-1.5">
              <label
                htmlFor="project-name"
                className="text-sm font-medium text-[#1E293B]"
              >
                Project Name
              </label>
              <Input
                id="project-name"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                maxLength={MAX_PROJECT_NAME_LENGTH}
                placeholder="e.g. Acme Product Website"
                disabled={submittingMode !== null}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="client-request"
                  className="text-sm font-medium text-[#1E293B]"
                >
                  Original Client Request
                </label>
                <span className="text-xs text-[#64748B]">
                  {originalRequest.length.toLocaleString()} /{" "}
                  {MAX_REQUEST_LENGTH.toLocaleString()}
                </span>
              </div>
              <Textarea
                id="client-request"
                rows={8}
                value={originalRequest}
                onChange={(e) => setOriginalRequest(e.target.value)}
                maxLength={MAX_REQUEST_LENGTH}
                placeholder="Paste the client email, chat message, or project brief..."
                disabled={submittingMode !== null}
                className="leading-relaxed"
              />
            </div>

            {submittingMode !== null && (
              <div className="flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-sm text-[#1E293B]">
                <BrandLogo variant="icon" size="sm" />
                <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                <span>
                  Analyzing requirements and verifying source quotations...
                </span>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={submittingMode !== null}
                onClick={handlePreviewOnly}
              >
                {submittingMode === "preview"
                  ? "Previewing..."
                  : "Preview Without Saving"}
              </Button>

              <Button
                type="submit"
                variant="primary"
                disabled={submittingMode !== null}
              >
                {submittingMode === "save"
                  ? "Analyzing & Saving..."
                  : "Analyze & Save Project"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {previewResult && (
        <div className="space-y-6 pt-4 border-t border-[#E2E8F0]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-[#1E293B]">
              Analysis Preview
            </h2>
            <span className="text-xs text-[#64748B]">
              Unsaved preview — click &ldquo;Analyze &amp; Save Project&rdquo;
              to store it.
            </span>
          </div>

          <AnalysisView
            projectOverview={previewResult.projectOverview}
            findings={previewResult.findings}
            verificationSummary={previewResult.verificationSummary}
            originalRequest={trimmedRequest}
          />

          <QuestionsView questions={previewResult.questions} />
        </div>
      )}
    </div>
  );
}
