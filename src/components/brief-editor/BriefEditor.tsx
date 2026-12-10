"use client";

import * as React from "react";
import {
  Check,
  Copy,
  Plus,
  RotateCcw,
  Save,
  Share2,
  Trash2,
} from "lucide-react";
import { ShareBriefPanel } from "@/components/collaboration/ShareBriefPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { saveGuestBrief } from "@/lib/guest/storage";
import type { ProjectBrief } from "@/types/analysis";

interface BriefEditorProps {
  projectId: string;
  analysisId: string;
  initialBrief: ProjectBrief;
  isGuestMode?: boolean;
  onSaved?: (brief: ProjectBrief) => void;
}

type ListFieldKey =
  | "objectives"
  | "confirmedScope"
  | "deliverables"
  | "technicalRequirements"
  | "responsibilities"
  | "dependencies"
  | "acceptanceCriteria"
  | "unresolvedDecisions";

const CONFIRMED_SECTIONS: Array<{
  key: Exclude<ListFieldKey, "unresolvedDecisions">;
  title: string;
  placeholder: string;
}> = [
  { key: "objectives", title: "Objectives", placeholder: "Add objective..." },
  {
    key: "confirmedScope",
    title: "Confirmed Scope",
    placeholder: "Add confirmed scope item...",
  },
  {
    key: "deliverables",
    title: "Deliverables",
    placeholder: "Add deliverable...",
  },
  {
    key: "technicalRequirements",
    title: "Technical Requirements",
    placeholder: "Add technical requirement...",
  },
  {
    key: "responsibilities",
    title: "Responsibilities",
    placeholder: "Add responsibility...",
  },
  {
    key: "dependencies",
    title: "Dependencies",
    placeholder: "Add dependency...",
  },
  {
    key: "acceptanceCriteria",
    title: "Acceptance Criteria",
    placeholder: "Add acceptance criterion...",
  },
];

function briefToMarkdown(brief: ProjectBrief): string {
  const listSection = (title: string, items: string[]) =>
    `## ${title}\n${items.map((item) => `- ${item}`).join("\n")}`;

  return [
    `# Project Brief: ${brief.projectName}`,
    `> ${brief.disclaimer}`,
    `## Project Overview\n${brief.projectOverview}`,
    listSection("Objectives", brief.objectives),
    listSection("Confirmed Scope", brief.confirmedScope),
    listSection("Deliverables", brief.deliverables),
    listSection("Technical Requirements", brief.technicalRequirements),
    `## Timeline\n${brief.timeline}`,
    `## Budget\n${brief.budget}`,
    listSection("Responsibilities", brief.responsibilities),
    listSection("Dependencies", brief.dependencies),
    listSection("Acceptance Criteria", brief.acceptanceCriteria),
    listSection(
      "Unresolved Decisions",
      brief.unresolvedDecisions.length > 0
        ? brief.unresolvedDecisions
        : ["None"]
    ),
  ].join("\n\n");
}

function getDraftStorageKey(projectId: string, analysisId: string): string {
  return `briefready-brief-draft-${projectId}-${analysisId}`;
}

export function BriefEditor({
  projectId,
  analysisId,
  initialBrief,
  isGuestMode = false,
  onSaved,
}: BriefEditorProps) {
  const storageKey = getDraftStorageKey(projectId, analysisId);

  const [brief, setBrief] = React.useState<ProjectBrief>(() => {
    if (typeof window === "undefined") return initialBrief;
    try {
      const savedDraft = window.sessionStorage.getItem(storageKey);
      if (savedDraft) {
        return JSON.parse(savedDraft) as ProjectBrief;
      }
    } catch {
      // Ignore invalid draft storage
    }
    return initialBrief;
  });

  const [saving, setSaving] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [showSharePanel, setShowSharePanel] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const isDirty = React.useMemo(
    () => JSON.stringify(brief) !== JSON.stringify(initialBrief),
    [brief, initialBrief]
  );

  // Persist unsaved edits across tab navigation
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (isDirty) {
        window.sessionStorage.setItem(storageKey, JSON.stringify(brief));
      } else {
        window.sessionStorage.removeItem(storageKey);
      }
    } catch {
      // Ignore storage quota issues
    }
  }, [brief, isDirty, storageKey]);

  const updateListItem = (key: ListFieldKey, index: number, value: string) => {
    setBrief((prev) => {
      const next = [...prev[key]];
      next[index] = value;
      return { ...prev, [key]: next };
    });
  };

  const addListItem = (key: ListFieldKey) => {
    setBrief((prev) => ({
      ...prev,
      [key]: [...prev[key], "To be confirmed"],
    }));
  };

  const removeListItem = (key: ListFieldKey, index: number) => {
    setBrief((prev) => {
      const filtered = prev[key].filter((_, i) => i !== index);
      return {
        ...prev,
        [key]:
          filtered.length > 0 || key === "unresolvedDecisions"
            ? filtered
            : ["To be confirmed"],
      };
    });
  };

  const handleCancel = () => {
    setBrief(initialBrief);
    setStatusMessage(null);
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(storageKey);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);

    try {
      const cleaned: ProjectBrief = {
        ...brief,
        projectName: brief.projectName.trim() || "To be confirmed",
        projectOverview: brief.projectOverview.trim() || "To be confirmed",
        timeline: brief.timeline.trim() || "To be confirmed",
        budget: brief.budget.trim() || "To be confirmed",
        objectives: brief.objectives.map((s) => s.trim()).filter(Boolean),
        confirmedScope: brief.confirmedScope
          .map((s) => s.trim())
          .filter(Boolean),
        deliverables: brief.deliverables.map((s) => s.trim()).filter(Boolean),
        technicalRequirements: brief.technicalRequirements
          .map((s) => s.trim())
          .filter(Boolean),
        responsibilities: brief.responsibilities
          .map((s) => s.trim())
          .filter(Boolean),
        dependencies: brief.dependencies.map((s) => s.trim()).filter(Boolean),
        acceptanceCriteria: brief.acceptanceCriteria
          .map((s) => s.trim())
          .filter(Boolean),
        unresolvedDecisions: brief.unresolvedDecisions
          .map((s) => s.trim())
          .filter(Boolean),
      };

      if (isGuestMode) {
        const updatedAnalysis = saveGuestBrief(projectId, cleaned);
        if (!updatedAnalysis) {
          throw new Error("Could not save brief to local guest storage.");
        }
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem(storageKey);
        }
        setBrief(updatedAnalysis.brief);
        onSaved?.(updatedAnalysis.brief);
        setStatusMessage({
          type: "success",
          text: "Brief saved locally.",
        });
        return;
      }

      const res = await fetch(`/api/projects/${projectId}/brief`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cleaned),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed to save brief.");
      }

      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(storageKey);
      }
      setBrief(json.data.brief);
      onSaved?.(json.data.brief);
      setStatusMessage({
        type: "success",
        text: "Brief saved.",
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to save project brief.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(briefToMarkdown(brief));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-[#1E293B]">
              Project Brief
            </h2>
            {isDirty && <Badge variant="unclear">Unsaved changes</Badge>}
          </div>
          <p className="text-sm text-[#64748B]">
            Missing or unverified fields are marked &ldquo;To be
            confirmed&rdquo;. Edits are preserved while switching tabs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isGuestMode && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowSharePanel((v) => !v)}
            >
              <Share2 className="h-3.5 w-3.5" />
              Share Brief
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Markdown
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!isDirty || saving}
            onClick={handleCancel}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={saving}>
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            statusMessage.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {showSharePanel && (
        <ShareBriefPanel projectId={projectId} analysisId={analysisId} />
      )}

      {/* Clean document sheet */}
      <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-white">
        {/* Core Summary */}
        <section className="p-5 sm:p-6 space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-[#64748B]">
            Overview &amp; Commercial Terms
          </h3>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#64748B]">
              Project Name
            </label>
            <Input
              value={brief.projectName}
              onChange={(e) =>
                setBrief((p) => ({ ...p, projectName: e.target.value }))
              }
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#64748B]">
              Project Overview
            </label>
            <Textarea
              value={brief.projectOverview}
              onChange={(e) =>
                setBrief((p) => ({ ...p, projectOverview: e.target.value }))
              }
              rows={3}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[#64748B]">
                  Timeline
                </label>
                {brief.timeline === "To be confirmed" && (
                  <Badge variant="unclear">To be confirmed</Badge>
                )}
              </div>
              <Input
                value={brief.timeline}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, timeline: e.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[#64748B]">
                  Budget
                </label>
                {brief.budget === "To be confirmed" && (
                  <Badge variant="unclear">To be confirmed</Badge>
                )}
              </div>
              <Input
                value={brief.budget}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, budget: e.target.value }))
                }
              />
            </div>
          </div>
        </section>

        {/* Confirmed Requirements Sections */}
        <section className="p-5 sm:p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-emerald-700">
              Confirmed Requirements
            </h3>
            <span className="text-xs text-[#64748B]">
              Based on verified client statements
            </span>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {CONFIRMED_SECTIONS.map((section) => {
              const items = brief[section.key];
              return (
                <div key={section.key} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-[#1E293B]">
                      {section.title}
                    </h4>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => addListItem(section.key)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {items.map((item, idx) => (
                      <div key={`${section.key}-${idx}`} className="flex gap-2">
                        <Input
                          value={item}
                          placeholder={section.placeholder}
                          onChange={(e) =>
                            updateListItem(section.key, idx, e.target.value)
                          }
                          className={
                            item === "To be confirmed"
                              ? "text-amber-800 bg-amber-50/40"
                              : undefined
                          }
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${section.title} item ${idx + 1}`}
                          onClick={() => removeListItem(section.key, idx)}
                        >
                          <Trash2 className="h-4 w-4 text-[#64748B] hover:text-red-600" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Unresolved Decisions */}
        <section className="p-5 sm:p-6 bg-[#F8FAFC] space-y-3 rounded-b-xl">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-amber-700">
                Unresolved Decisions
              </h3>
              <p className="text-xs text-[#64748B]">
                Items requiring client confirmation before scope sign-off.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => addListItem("unresolvedDecisions")}
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          </div>

          {brief.unresolvedDecisions.length === 0 ? (
            <p className="text-sm text-[#64748B]">No unresolved decisions.</p>
          ) : (
            <div className="space-y-2">
              {brief.unresolvedDecisions.map((item, idx) => (
                <div key={`unresolved-${idx}`} className="flex gap-2">
                  <Input
                    value={item}
                    placeholder="Add unresolved decision..."
                    onChange={(e) =>
                      updateListItem("unresolvedDecisions", idx, e.target.value)
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove unresolved decision ${idx + 1}`}
                    onClick={() => removeListItem("unresolvedDecisions", idx)}
                  >
                    <Trash2 className="h-4 w-4 text-[#64748B] hover:text-red-600" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </form>
  );
}
