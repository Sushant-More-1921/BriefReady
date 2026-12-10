"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getWorkspaceCache,
  setWorkspaceCache,
} from "@/lib/cache/workspace-cache";
import { setAppUsageMode } from "@/lib/guest/storage";

export function EntryActions() {
  const router = useRouter();
  const cachedAuth = getWorkspaceCache<{ user: unknown | null }>(
    "auth:session"
  );
  const [authenticated, setAuthenticated] = React.useState<boolean | null>(
    cachedAuth ? Boolean(cachedAuth.user) : null
  );

  React.useEffect(() => {
    if (getWorkspaceCache<{ user: unknown | null }>("auth:session")) {
      return;
    }
    let active = true;
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        const isAuthed = Boolean(json?.success && json.data?.authenticated);
        setWorkspaceCache("auth:session", {
          user: isAuthed ? json.data.user : null,
        });
        setAuthenticated(isAuthed);
      })
      .catch(() => {
        if (active) setAuthenticated(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
        <div className="h-11 w-32 rounded-lg border border-[#E2E8F0] bg-slate-100 animate-pulse" />
      ) : authenticated ? (
        <Link href="/dashboard">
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
