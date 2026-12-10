"use client";

import * as React from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  ShieldOff,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type {
  CollaborationSummaryDTO,
  SharedBriefDTO,
  ShareLinkStatus,
} from "@/types/collaboration";

interface ShareBriefPanelProps {
  projectId: string;
  analysisId?: string;
  initialSummary?: CollaborationSummaryDTO | null;
  onUpdated?: () => void;
}

function getStatusBadgeVariant(
  status: ShareLinkStatus
): "confirmed" | "unclear" | "missing" | "default" {
  if (status === "Active") return "confirmed";
  if (status === "Expired") return "unclear";
  if (status === "Revoked") return "missing";
  return "default";
}

function getStatusLabel(status: ShareLinkStatus): string {
  if (status === "NotShared") return "Not Shared";
  return status;
}

export function ShareBriefPanel({
  projectId,
  analysisId,
  initialSummary,
  onUpdated,
}: ShareBriefPanelProps) {
  const [localOverride, setLocalOverride] = React.useState<{
    shareStatus: ShareLinkStatus;
    activeShare: SharedBriefDTO | null;
  } | null>(null);
  const [fetchedState, setFetchedState] = React.useState<{
    shareStatus: ShareLinkStatus;
    activeShare: SharedBriefDTO | null;
  } | null>(null);
  const [loading, setLoading] = React.useState(!initialSummary);
  const [submitting, setSubmitting] = React.useState(false);
  const [revoking, setRevoking] = React.useState(false);
  const [confirmRevokeOpen, setConfirmRevokeOpen] = React.useState(false);
  const [expiresInDays, setExpiresInDays] = React.useState<string>("14");
  const [copied, setCopied] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  React.useEffect(() => {
    if (initialSummary) return;
    let active = true;
    const qs = new URLSearchParams({ projectId });
    if (analysisId) qs.set("analysisId", analysisId);
    fetch(`/api/share?${qs.toString()}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(
            json?.error?.message || "Failed to load sharing status."
          );
        }
        return json.data.summary as CollaborationSummaryDTO;
      })
      .then((summary) => {
        if (active) {
          setFetchedState({
            shareStatus: summary.shareStatus,
            activeShare: summary.activeShare,
          });
        }
      })
      .catch((err) => {
        if (active) {
          setFeedback({
            type: "error",
            text:
              err instanceof Error
                ? err.message
                : "Failed to load sharing status.",
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, analysisId, initialSummary]);

  const shareStatus: ShareLinkStatus =
    localOverride?.shareStatus ??
    initialSummary?.shareStatus ??
    fetchedState?.shareStatus ??
    "NotShared";
  const activeShare: SharedBriefDTO | null =
    localOverride !== null
      ? localOverride.activeShare
      : (initialSummary?.activeShare ?? fetchedState?.activeShare ?? null);

  const fullShareUrl = React.useMemo(() => {
    if (!activeShare?.sharePath) return "";
    if (typeof window === "undefined") return activeShare.sharePath;
    return `${window.location.origin}${activeShare.sharePath}`;
  }, [activeShare]);

  const handleGenerateShare = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const parsedDays =
        expiresInDays === "never" ? null : Number.parseInt(expiresInDays, 10);
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          ...(analysisId ? { analysisId } : {}),
          expiresInDays: Number.isFinite(parsedDays) ? parsedDays : null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(
          json?.error?.message || "Failed to generate sharing link."
        );
      }
      const created = json.data.share as SharedBriefDTO;
      setLocalOverride({
        shareStatus: "Active",
        activeShare: created,
      });
      setFeedback({
        type: "success",
        text: "Secure sharing link generated. Copy and send it to your client.",
      });
      onUpdated?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to generate sharing link.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async () => {
    setRevoking(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/share", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          ...(activeShare?.id ? { shareId: activeShare.id } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed to revoke link.");
      }
      setLocalOverride({
        shareStatus: "Revoked",
        activeShare: null,
      });
      setConfirmRevokeOpen(false);
      setFeedback({
        type: "success",
        text: "Sharing link revoked. Clients can no longer access it.",
      });
      onUpdated?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to revoke link.",
      });
    } finally {
      setRevoking(false);
    }
  };

  const handleCopy = async () => {
    if (!fullShareUrl) return;
    await navigator.clipboard.writeText(fullShareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[#2563EB]" />
            <h3 className="text-sm font-semibold text-[#1E293B]">
              Client Brief Sharing
            </h3>
            <Badge variant={getStatusBadgeVariant(shareStatus)}>
              {getStatusLabel(shareStatus)}
            </Badge>
          </div>
          <p className="text-xs text-[#64748B]">
            Generate a secure, token-protected link so your client can review
            this brief, answer clarification questions, and approve or reject
            requirements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(e.target.value)}
            aria-label="Link expiration"
            disabled={loading || submitting}
            className="h-8 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#1E293B]"
          >
            <option value="7">Expires in 7 days</option>
            <option value="14">Expires in 14 days</option>
            <option value="30">Expires in 30 days</option>
            <option value="never">No expiration</option>
          </select>

          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleGenerateShare}
            disabled={loading || submitting}
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Generating...
              </>
            ) : activeShare ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                Regenerate Link
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" />
                Generate Share Link
              </>
            )}
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
      ) : activeShare && activeShare.sharePath ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <input
              type="text"
              readOnly
              value={fullShareUrl}
              aria-label="Client sharing link"
              className="flex-1 min-w-[200px] bg-transparent font-mono text-xs text-[#1E293B] focus:outline-none"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopy}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Link
                </>
              )}
            </Button>
            <a
              href={activeShare.sharePath}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button type="button" variant="outline" size="sm">
                <ExternalLink className="h-3.5 w-3.5" />
                Open
              </Button>
            </a>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setConfirmRevokeOpen(true)}
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
            >
              <ShieldOff className="h-3.5 w-3.5" />
              Revoke
            </Button>
          </div>
          <p className="text-[11px] text-[#64748B]">
            Shared analysis v{activeShare.analysisVersion} · Created{" "}
            {new Date(activeShare.createdAt).toLocaleString()}
            {activeShare.expiresAt
              ? ` · Expires ${new Date(activeShare.expiresAt).toLocaleString()}`
              : " · Never expires"}
          </p>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#64748B]">
          No active sharing link. Click &ldquo;Generate Share Link&rdquo; to
          create a secure client review link.
        </p>
      )}

      {feedback && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <ConfirmDialog
        open={confirmRevokeOpen}
        title="Revoke Sharing Link?"
        description="Once revoked, any client opening this link will immediately lose access. Existing responses and decision history remain preserved."
        confirmLabel="Revoke Link"
        confirmVariant="destructive"
        busy={revoking}
        onConfirm={handleRevoke}
        onCancel={() => setConfirmRevokeOpen(false)}
      />
    </div>
  );
}
