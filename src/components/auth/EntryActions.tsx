"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  fetchAuthSessionOnce,
  getWorkspaceCache,
  prefetchDashboardProjects,
} from "@/lib/cache/workspace-cache";
import { setAppUsageMode } from "@/lib/guest/storage";
import { useDelayedSkeleton } from "@/lib/use-delayed-skeleton";

export function EntryActions() {
  const router = useRouter();
  const cachedAuth = getWorkspaceCache<{ user: unknown | null }>(
    "auth:session"
  );
  const [authenticated, setAuthenticated] = React.useState<boolean | null>(
    cachedAuth ? Boolean(cachedAuth.user) : null
  );
  const showAuthSkeleton = useDelayedSkeleton(authenticated === null, 150);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.has("code") || sp.has("error") || sp.has("error_code")) {
        window.location.replace(`/auth/callback${window.location.search}`);
        return;
      }
    }

    router.prefetch("/dashboard/new");
    router.prefetch("/auth");
    router.prefetch("/dashboard");

    let active = true;
    void fetchAuthSessionOnce()
      .then((snapshot) => {
        if (!active) return;
        setAuthenticated(Boolean(snapshot?.authenticated));
      })
      .catch(() => {
        if (active) setAuthenticated(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const handleTryBriefReady = () => {
    setAppUsageMode("guest");
    router.push("/dashboard/new");
  };

  return (
    <div className="flex flex-wrap items-center gap-3 pt-2">
      <Button
        type="button"
        variant="primary"
        size="lg"
        onClick={handleTryBriefReady}
      >
        Try BriefReady
        <ArrowRight className="h-4 w-4" />
      </Button>

      {authenticated === null ? (
        showAuthSkeleton ? (
          <div className="h-11 w-32 rounded-lg border border-[#E2E8F0] bg-slate-100 animate-pulse" />
        ) : null
      ) : authenticated ? (
        <Link
          href="/dashboard"
          onMouseEnter={() => prefetchDashboardProjects()}
          onFocus={() => prefetchDashboardProjects()}
        >
          <Button variant="outline" size="lg">
            Open Dashboard
          </Button>
        </Link>
      ) : (
        <Link href="/auth">
          <Button variant="outline" size="lg">
            <LogIn className="h-4 w-4" />
            Sign In
          </Button>
        </Link>
      )}
    </div>
  );
}
