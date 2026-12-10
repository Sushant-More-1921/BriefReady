"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { invalidateWorkspaceCache } from "@/lib/cache/workspace-cache";
import {
  getGuestProjects,
  markGuestProjectsAsMigrated,
  setAppUsageMode,
} from "@/lib/guest/storage";
import type { ProjectDetailDTO } from "@/types/project";
import { MigrationDialog } from "./MigrationDialog";

type AuthTab = "signin" | "signup" | "forgot" | "recovery";

export function AuthForm() {
  const router = useRouter();
  const [tab, setTab] = React.useState<AuthTab>("signin");
  const [supabaseConfigured, setSupabaseConfigured] = React.useState<
    boolean | null
  >(null);
  const [recoveryToken, setRecoveryToken] = React.useState<string | null>(null);
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  const [pendingMigrationProjects, setPendingMigrationProjects] =
    React.useState<ProjectDetailDTO[]>([]);
  const [migrationOpen, setMigrationOpen] = React.useState(false);

  React.useEffect(() => {
    let active = true;

    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        if (json?.success) {
          setSupabaseConfigured(Boolean(json.data?.supabaseConfigured));
        }
      })
      .catch(() => {
        if (active) setSupabaseConfigured(false);
      });

    if (typeof window !== "undefined" && window.location.hash) {
      const hashParams = new URLSearchParams(
        window.location.hash.replace(/^#/, "")
      );
      const token = hashParams.get("access_token");
      const type = hashParams.get("type");
      const hashError =
        hashParams.get("error_description") || hashParams.get("error");

      Promise.resolve().then(() => {
        if (!active) return;
        if (token && type === "recovery") {
          setRecoveryToken(token);
          setTab("recovery");
          setError(null);
          setSuccessMsg(
            "Recovery link verified. Enter a new password for your account."
          );
        } else if (type === "signup" && token) {
          if (typeof window !== "undefined") {
            window.history.replaceState(null, "", window.location.pathname);
          }
          setTab("signin");
          setError(null);
          setSuccessMsg(
            "Email verified! You can now sign in to your account."
          );
        } else if (hashError) {
          setError(hashError.replace(/\+/g, " "));
        }
      });
    }

    return () => {
      active = false;
    };
  }, []);

  const handleContinueAfterAuth = async () => {
    setAppUsageMode("authenticated");
    invalidateWorkspaceCache("");
    const localProjects = getGuestProjects();

    if (localProjects.length > 0) {
      try {
        const res = await fetch("/api/projects/migration-status");
        const json = await res.json();
        const migratedIds: string[] =
          res.ok && json.success ? json.data.migratedSourceIds ?? [] : [];
        if (migratedIds.length > 0) {
          markGuestProjectsAsMigrated(migratedIds);
        }
        const migratedSet = new Set(migratedIds);
        const unmigrated = localProjects.filter((p) => !migratedSet.has(p.id));
        if (unmigrated.length > 0) {
          setPendingMigrationProjects(unmigrated);
          setMigrationOpen(true);
          return;
        }
      } catch {
        setPendingMigrationProjects(localProjects);
        setMigrationOpen(true);
        return;
      }
    }

    router.push("/dashboard");
    router.refresh();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const trimmedEmail = email.trim();
    if (tab !== "recovery") {
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setError("Please enter a valid email address.");
        return;
      }
    }

    if (tab === "signup" || tab === "recovery") {
      if (tab === "signup" && fullName.trim().length < 2) {
        setError("Full name must be at least 2 characters.");
        return;
      }
      if (password.length < 6) {
        setError("Password must be at least 6 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    } else if (tab === "signin") {
      if (!password) {
        setError("Please enter your password.");
        return;
      }
    }

    setSubmitting(true);
    try {
      if (tab === "recovery") {
        if (!recoveryToken) {
          throw new Error("Missing or expired recovery token.");
        }
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accessToken: recoveryToken,
            password,
            confirmPassword,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Password reset failed.");
        }
        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", window.location.pathname);
        }
        setRecoveryToken(null);
        setPassword("");
        setConfirmPassword("");
        setTab("signin");
        setSuccessMsg(
          json.data?.message || "Password updated successfully. You can now sign in."
        );
      } else if (tab === "signin") {
        const res = await fetch("/api/auth/signin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: trimmedEmail, password }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Sign in failed.");
        }
        await handleContinueAfterAuth();
      } else if (tab === "signup") {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: trimmedEmail,
            password,
            confirmPassword,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Account creation failed.");
        }
        if (json.data.needsEmailVerification) {
          setSuccessMsg(
            json.data.message ||
              "Account created! Check your inbox to verify your email before signing in."
          );
          setTab("signin");
        } else {
          await handleContinueAfterAuth();
        }
      } else {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: trimmedEmail }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Could not send reset email.");
        }
        setSuccessMsg(
          json.data.message ||
            "If an account exists for that email, a reset link has been sent."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Authentication request failed."
      );
    } finally {
      setSubmitting(false);
    }
  };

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
            <div>
              <CardTitle className="text-xl">
                {tab === "signin"
                  ? "Sign in to BriefReady"
                  : tab === "signup"
                    ? "Create your account"
                    : tab === "recovery"
                      ? "Set a new password"
                      : "Reset your password"}
              </CardTitle>
              <p className="mt-1 text-xs text-[#64748B]">
                {tab === "signin"
                  ? "Access your synced projects across devices and import local guest projects."
                  : tab === "signup"
                    ? "Create an account to securely store and collaborate on project briefs."
                    : tab === "recovery"
                      ? "Choose a new password for your BriefReady account."
                      : "Enter your account email to receive a password reset link."}
              </p>
            </div>

            {tab !== "recovery" && (
              <div className="flex gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1">
                {(
                  [
                    { key: "signin", label: "Sign In" },
                    { key: "signup", label: "Sign Up" },
                    { key: "forgot", label: "Reset" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setTab(item.key);
                      setError(null);
                      setSuccessMsg(null);
                    }}
                    className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      tab === item.key
                        ? "bg-white text-[#1E293B] shadow-xs"
                        : "text-[#64748B] hover:text-[#1E293B]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </CardHeader>

          <CardContent className="pt-5">
            <form onSubmit={handleSubmit} className="space-y-4">
              {(tab === "signup" || tab === "recovery") && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-fullname"
                    className="text-xs font-medium text-[#1E293B]"
                  >
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#64748B]" />
                    <Input
                      id="auth-fullname"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Sushant More"
                      className="pl-9"
                      disabled={submitting}
                    />
                  </div>
                </div>
              )}

              {tab !== "recovery" && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-email"
                    className="text-xs font-medium text-[#1E293B]"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#64748B]" />
                    <Input
                      id="auth-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="pl-9"
                      disabled={submitting}
                    />
                  </div>
                </div>
              )}

              {tab === "forgot" && supabaseConfigured === false && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 space-y-1">
                  <p className="font-medium">
                    Email reset requires a Supabase Publishable or Anon API key
                  </p>
                  <p className="text-amber-800">
                    Add{" "}
                    <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
                    (your Publishable key <code className="font-mono">sb_publishable_...</code> or Legacy{" "}
                    <code className="font-mono">anon</code> public key from Supabase{" "}
                    <em>Project Settings → API Keys</em>, not the Legacy JWT secret) in{" "}
                    <code className="font-mono">.env</code> to send recovery emails. If you are already signed in, you can change your password inside <strong>Account Profile</strong>.
                  </p>
                </div>
              )}

              {tab !== "forgot" && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="auth-password"
                      className="text-xs font-medium text-[#1E293B]"
                    >
                      Password
                    </label>
                    {tab === "signin" && (
                      <button
                        type="button"
                        onClick={() => {
                          setTab("forgot");
                          setError(null);
                          setSuccessMsg(null);
                        }}
                        className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#64748B]" />
                    <Input
                      id="auth-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="pl-9 pr-10"
                      disabled={submitting}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-2.5 top-2.5 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {(tab === "signup" || tab === "recovery") && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-confirm-password"
                    className="text-xs font-medium text-[#1E293B]"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#64748B]" />
                    <Input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm password"
                      className="pl-9 pr-10"
                      disabled={submitting}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={
                        showConfirmPassword
                          ? "Hide confirm password"
                          : "Show confirm password"
                      }
                      className="absolute right-2.5 top-2.5 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={
                  submitting ||
                  (tab === "forgot" && supabaseConfigured === false)
                }
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Please wait...
                  </>
                ) : tab === "signin" ? (
                  "Sign In"
                ) : tab === "signup" ? (
                  "Create Account"
                ) : tab === "recovery" ? (
                  "Update Password"
                ) : (
                  "Send Reset Link"
                )}
              </Button>

              <div className="pt-2 border-t border-[#E2E8F0] text-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleTryGuest}
                  className="w-full text-xs text-[#64748B]"
                >
                  Continue without signing in (Try BriefReady)
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      <MigrationDialog
        open={migrationOpen}
        projects={pendingMigrationProjects}
        onCompleted={() => {
          setMigrationOpen(false);
          router.push("/dashboard");
          router.refresh();
        }}
        onNotNow={() => {
          setMigrationOpen(false);
          router.push("/dashboard");
          router.refresh();
        }}
      />
    </div>
  );
}
