"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { MigrationDialog } from "@/components/auth/MigrationDialog";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  classifySupabaseAuthError,
  sanitizeLocalRedirectPath,
} from "@/lib/auth/errors";
import {
  createSupabaseBrowserAuthClient,
  type PublicSupabaseConfig,
} from "@/lib/auth/supabase-browser";
import { invalidateWorkspaceCache } from "@/lib/cache/workspace-cache";
import {
  getGuestProjects,
  markGuestProjectsAsMigrated,
  setAppUsageMode,
} from "@/lib/guest/storage";
import type { ProjectDetailDTO } from "@/types/project";

const pkceExchangePromises = new Map<
  string,
  Promise<{
    accessToken: string | null;
    error: { code?: string; message?: string } | null;
  }>
>();

function exchangePkceCodeOnce(
  pkceCode: string,
  publicConfig: PublicSupabaseConfig | null
): Promise<{
  accessToken: string | null;
  error: { code?: string; message?: string } | null;
}> {
  const existing = pkceExchangePromises.get(pkceCode);
  if (existing) return existing;

  const promise = (async () => {
    const supabase = createSupabaseBrowserAuthClient(publicConfig);
    if (!supabase) {
      return {
        accessToken: null,
        error: {
          code: "config_missing",
          message: "Supabase Auth browser client is not configured.",
        },
      };
    }
    const { data, error } =
      await supabase.auth.exchangeCodeForSession(pkceCode);
    if (error || !data.session?.access_token) {
      return {
        accessToken: null,
        error: error
          ? { code: (error as { code?: string }).code, message: error.message }
          : { message: "Session exchange failed." },
      };
    }
    return { accessToken: data.session.access_token, error: null };
  })();

  pkceExchangePromises.set(pkceCode, promise);
  return promise;
}

function getSafeOAuthHint(rawDesc: string): string | null {
  const lower = rawDesc.toLowerCase();
  if (lower.includes("unable to exchange external code")) {
    return "Verify your Google OAuth Client Secret in Supabase Dashboard matches Google Cloud Console and that https://fnfrqnwcrslbqiqhjhvl.supabase.co/auth/v1/callback is in Authorized Redirect URIs.";
  }
  if (lower.includes("code verifier") || lower.includes("pkce")) {
    return "Sign-In must finish in the same browser and origin where it started (do not mix 127.0.0.1 and localhost).";
  }
  if (lower.includes("redirect") && lower.includes("mismatch")) {
    return "Check Redirect URLs in Supabase Authentication URL Configuration and Google Cloud Console.";
  }
  if (lower.includes("database error saving new user")) {
    return "Supabase Auth could not save the new OAuth user profile. Check Supabase Auth logs.";
  }
  return null;
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const [statusMessage, setStatusMessage] = React.useState(
    "Completing authentication..."
  );
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [errorHint, setErrorHint] = React.useState<string | null>(null);
  const [pendingMigrationProjects, setPendingMigrationProjects] =
    React.useState<ProjectDetailDTO[]>([]);
  const [migrationOpen, setMigrationOpen] = React.useState(false);
  const [redirectPath, setRedirectPath] = React.useState("/dashboard");

  React.useEffect(() => {
    let active = true;

    (async () => {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const hashParams = new URLSearchParams(
          window.location.hash.replace(/^#/, "")
        );

        const safeNext = sanitizeLocalRedirectPath(
          searchParams.get("next"),
          "/dashboard"
        );
        if (active) setRedirectPath(safeNext);

        const errorParam =
          searchParams.get("error") || hashParams.get("error") || "";
        const errorCode =
          searchParams.get("error_code") || hashParams.get("error_code") || "";
        const errorDesc =
          searchParams.get("error_description") ||
          hashParams.get("error_description") ||
          "";
        const flowType =
          searchParams.get("type") || hashParams.get("type") || "";

        if (errorParam || errorCode || errorDesc) {
          const context =
            flowType === "recovery"
              ? "reset"
              : flowType === "signup" ||
                  flowType === "email" ||
                  errorCode === "otp_expired"
                ? "resend"
                : "oauth";
          const classified = classifySupabaseAuthError(
            { code: errorCode || errorParam, message: errorDesc || errorParam },
            context
          );
          if (active) {
            setErrorMessage(classified.message);
            setErrorHint(getSafeOAuthHint(`${errorParam} ${errorDesc}`));
          }
          return;
        }

        const sessionMetaRes = await fetch("/api/auth/session");
        const sessionMetaJson = await sessionMetaRes.json().catch(() => null);
        const publicConfig = (sessionMetaJson?.data?.supabasePublicConfig ??
          null) as PublicSupabaseConfig | null;

        let accessToken = hashParams.get("access_token");
        const pkceCode = searchParams.get("code");

        if (!accessToken && pkceCode) {
          const exchanged = await exchangePkceCodeOnce(pkceCode, publicConfig);
          if (exchanged.error?.code === "config_missing") {
            if (active) {
              setErrorMessage(
                "Authentication is temporarily unavailable. Please try again later or continue using Try BriefReady."
              );
            }
            return;
          }
          if (exchanged.error || !exchanged.accessToken) {
            const context =
              flowType === "recovery"
                ? "reset"
                : flowType === "signup"
                  ? "resend"
                  : "oauth";
            const classified = classifySupabaseAuthError(
              exchanged.error || { message: "Session exchange failed" },
              context
            );
            if (active) {
              setErrorMessage(classified.message);
              setErrorHint(
                getSafeOAuthHint(exchanged.error?.message || "")
              );
            }
            return;
          }
          accessToken = exchanged.accessToken;
        }

        if (!accessToken) {
          router.replace("/auth");
          return;
        }

        if (flowType === "recovery") {
          window.location.replace(
            `/auth#access_token=${encodeURIComponent(accessToken)}&type=recovery`
          );
          return;
        }

        if (active) setStatusMessage("Establishing your BriefReady session...");

        const oauthSessionRes = await fetch("/api/auth/oauth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessToken }),
        });
        const oauthJson = await oauthSessionRes.json().catch(() => null);

        if (!oauthSessionRes.ok || !oauthJson?.success) {
          if (active) {
            setErrorMessage(
              oauthJson?.error?.message ||
                "Google Sign-In couldn't be completed. Please try again or use email/password."
            );
          }
          return;
        }

        setAppUsageMode("authenticated");
        invalidateWorkspaceCache("");

        const localProjects = getGuestProjects();
        if (localProjects.length > 0) {
          try {
            const migRes = await fetch("/api/projects/migration-status");
            const migJson = await migRes.json();
            const migratedIds: string[] =
              migRes.ok && migJson.success
                ? migJson.data.migratedSourceIds ?? []
                : [];
            if (migratedIds.length > 0) {
              markGuestProjectsAsMigrated(migratedIds);
            }
            const migratedSet = new Set(migratedIds);
            const unmigrated = localProjects.filter(
              (p) => !migratedSet.has(p.id)
            );
            if (unmigrated.length > 0 && active) {
              setPendingMigrationProjects(unmigrated);
              setMigrationOpen(true);
              return;
            }
          } catch {
            if (active) {
              setPendingMigrationProjects(localProjects);
              setMigrationOpen(true);
              return;
            }
          }
        }

        router.replace(safeNext);
        router.refresh();
      } catch (err) {
        const classified = classifySupabaseAuthError(err, "oauth");
        if (active) {
          setErrorMessage(classified.message);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [router]);

  const handleTryGuest = () => {
    setAppUsageMode("guest");
    router.push("/dashboard");
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-md space-y-5">
        <button
          type="button"
          onClick={handleTryGuest}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#64748B] hover:text-[#1E293B] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Try BriefReady (Guest Mode)
        </button>

        <Card>
          <CardHeader className="border-b border-[#E2E8F0] space-y-3">
            <BrandLogo variant="full" size="md" />
            <CardTitle className="text-lg">
              {errorMessage ? "Authentication Notice" : "Signing You In"}
            </CardTitle>
          </CardHeader>

          <CardContent className="pt-5 space-y-4">
            {errorMessage ? (
              <>
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 space-y-1.5">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{errorMessage}</span>
                  </div>
                  {errorHint && (
                    <p className="pl-6 text-[11px] text-red-700">{errorHint}</p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Link href="/auth">
                    <Button variant="primary" className="w-full">
                      Try Again
                    </Button>
                  </Link>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleTryGuest}
                    className="w-full"
                  >
                    Continue with Try BriefReady
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-3 py-4 text-sm text-[#64748B]">
                <Loader2 className="h-4 w-4 animate-spin text-[#2563EB] shrink-0" />
                <span>{statusMessage}</span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <MigrationDialog
        open={migrationOpen}
        projects={pendingMigrationProjects}
        onCompleted={() => {
          setMigrationOpen(false);
          router.replace(redirectPath);
          router.refresh();
        }}
        onNotNow={() => {
          setMigrationOpen(false);
          router.replace(redirectPath);
          router.refresh();
        }}
      />
    </div>
  );
}
