"use client";

import * as React from "react";
import { Check, Copy, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { patchGuestChecklist } from "@/lib/guest/storage";
import type { ChecklistPatchInput } from "@/lib/projects/repository";
import type { ChecklistItemDTO } from "@/types/project";

interface ChecklistManagerProps {
  projectId: string;
  initialItems: ChecklistItemDTO[];
  isGuestMode?: boolean;
  onUpdated?: (items: ChecklistItemDTO[]) => void;
}

export function ChecklistManager({
  projectId,
  initialItems,
  isGuestMode = false,
  onUpdated,
}: ChecklistManagerProps) {
  const [items, setItems] = React.useState<ChecklistItemDTO[]>(initialItems);
  const [newTitle, setNewTitle] = React.useState("");
  const [newDescription, setNewDescription] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const total = items.length;
  const completedCount = items.filter((i) => i.completed).length;
  const percentage =
    total === 0 ? 0 : Math.round((completedCount / total) * 100);

  const patchChecklist = async (payload: ChecklistPatchInput) => {
    if (isGuestMode) {
      const updated = patchGuestChecklist(projectId, payload);
      if (!updated) {
        throw new Error("Could not update local checklist.");
      }
      setItems(updated);
      onUpdated?.(updated);
      return;
    }

    const res = await fetch(`/api/projects/${projectId}/checklist`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json?.error?.message || "Failed to update checklist.");
    }
    setItems(json.data.items);
    onUpdated?.(json.data.items);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setAdding(true);
    setError(null);
    try {
      await patchChecklist({
        action: "add",
        title: newTitle.trim(),
        description: newDescription.trim(),
      });
      setNewTitle("");
      setNewDescription("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add item.");
    } finally {
      setAdding(false);
    }
  };

  const handleToggle = async (item: ChecklistItemDTO) => {
    setBusyId(item.id);
    setError(null);
    try {
      await patchChecklist({
        action: "update",
        itemId: item.id,
        completed: !item.completed,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update item.");
    } finally {
      setBusyId(null);
    }
  };

  const handleTitleBlur = async (item: ChecklistItemDTO, nextTitle: string) => {
    const trimmed = nextTitle.trim();
    if (!trimmed || trimmed === item.title) return;
    setBusyId(item.id);
    setError(null);
    try {
      await patchChecklist({
        action: "update",
        itemId: item.id,
        title: trimmed,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rename item.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (itemId: string) => {
    setBusyId(itemId);
    setError(null);
    try {
      await patchChecklist({
        action: "delete",
        itemId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete item.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async () => {
    const text = items
      .map(
        (item) =>
          `- [${item.completed ? "x" : " "}] ${item.title}${
            item.description ? `: ${item.description}` : ""
          }`
      )
      .join("\n");
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#1E293B]">
            Deliverables Checklist
          </h2>
          <p className="text-sm text-[#64748B]">
            Generated from confirmed deliverables only.
          </p>
        </div>

        {items.length > 0 && (
          <Button variant="outline" size="sm" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Checklist
              </>
            )}
          </Button>
        )}
      </div>

      {/* Progress */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-[#1E293B]">
            {completedCount} of {total} completed
          </span>
          <span className="font-semibold text-[#2563EB]">{percentage}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-[#2563EB] transition-all duration-200"
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Checklist */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white divide-y divide-[#E2E8F0]">
        {items.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#64748B]">
            No confirmed deliverables yet. Add an approved deliverable below.
          </p>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="flex items-start gap-3 p-4 hover:bg-[#F8FAFC] transition-colors"
            >
              <input
                type="checkbox"
                checked={item.completed}
                disabled={busyId === item.id}
                onChange={() => handleToggle(item)}
                aria-label={`Mark ${item.title} complete`}
                className="mt-2.5 h-4 w-4 rounded border-[#E2E8F0] text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
              />
              <div className="flex-1 space-y-1">
                <Input
                  defaultValue={item.title}
                  disabled={busyId === item.id}
                  onBlur={(e) => handleTitleBlur(item, e.target.value)}
                  className={
                    item.completed
                      ? "line-through text-[#64748B]"
                      : "font-medium"
                  }
                />
                {item.description && (
                  <p className="text-xs text-[#64748B]">{item.description}</p>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={busyId === item.id}
                onClick={() => handleDelete(item.id)}
                aria-label={`Delete ${item.title}`}
              >
                <Trash2 className="h-4 w-4 text-[#64748B] hover:text-red-600" />
              </Button>
            </div>
          ))
        )}

        <form
          onSubmit={handleAdd}
          className="flex flex-col gap-2 bg-[#F8FAFC] p-4 sm:flex-row rounded-b-xl"
        >
          <Input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New deliverable title..."
            className="sm:flex-1"
          />
          <Input
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="Optional description..."
            className="sm:flex-1"
          />
          <Button
            type="submit"
            variant="primary"
            disabled={adding || !newTitle.trim()}
          >
            <Plus className="h-4 w-4" />
            {adding ? "Adding..." : "Add Item"}
          </Button>
        </form>
      </div>
    </div>
  );
}
