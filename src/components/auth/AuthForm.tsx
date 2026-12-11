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
  RefreshCw,
  User,
} from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { classifySupabaseAuthError } from "@/lib/auth/errors";
import {
  createSupabaseBrowserAuthClient,
  type PublicSupabaseConfig,
} from "@/lib/auth/supabase-browser";
import {
  fetchAuthSessionOnce,
  invalidateWorkspaceCache,
} from "@/lib/cache/workspace-cache";
import {
  getGuestProjects,
  markGuestProjectsAsMigrated,
  setAppUsageMode,
} from "@/lib/guest/storage";
import type { ProjectDetailDTO } from "@/types/project";
import { MigrationDialog } from "./MigrationDialog";

type AuthTab = "signin" | "signup" | "forgot" | "recovery";

function GoogleBrandIcon() {
  return (
    <svg
      className="h-4 w-4 shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AuthForm() {
  const router = useRouter();
  const [tab, setTab] = React.useState<AuthTab>("signin");
  const [supabaseConfigured, setSupabaseConfigured] = React.useState<
    boolean | null
  >(null);
  const [supabasePublicConfig, setSupabasePublicConfig] =
    React.useState<PublicSupabaseConfig | null>(null);
  const [recoveryToken, setRecoveryToken] = React.useState<string | null>(null);
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [googleLoading, setGoogleLoading] = React.useState(false);
  const [resendingVerification, setResendingVerification] =
    React.useState(false);
  const [canResendVerification, setCanResendVerification] =
    React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [retryableError, setRetryableError] = React.useState(false);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  const [pendingMigrationProjects, setPendingMigrationProjects] =
    React.useState<ProjectDetailDTO[]>([]);
  const [migrationOpen, setMigrationOpen] = React.useState(false);

  React.useEffect(() => {
    let active = true;

    void fetchAuthSessionOnce()
      .then((snapshot) => {
        if (!active) return;
        if (snapshot) {
          setSupabaseConfigured(snapshot.supabaseConfigured);
          setSupabasePublicConfig(snapshot.supabasePublicConfig);
        } else {
          setSupabaseConfigured(false);
        }
      })
      .catch(() => {
        if (active) setSupabaseConfigured(false);
      });

    if (typeof window !== "undefined") {
      const hashParams = new URLSearchParams(
        window.location.hash.replace(/^#/, "")
      );
      const searchParams = new URLSearchParams(window.location.search);

      const pkceCode = searchParams.get("code");
      if (pkceCode) {
        window.location.replace(`/auth/callback${window.location.search}`);
        return;
      }

      const token = hashParams.get("access_token");
      const type = hashParams.get("type") || searchParams.get("type");
      const hashError =
        hashParams.get("error_description") ||
        hashParams.get("error") ||
        searchParams.get("error_description") ||
        searchParams.get("error");
      const errorCode =
        hashParams.get("error_code") || searchParams.get("error_code") || "";

      Promise.resolve().then(() => {
        if (!active) return;
        if (token && type === "recovery") {
          setRecoveryToken(token);
          setTab("recovery");
          setError(null);
          setRetryableError(false);
          setSuccessMsg(
            "Recovery link verified. Enter a new password for your account."
          );
        } else if (type === "signup" && token) {
          window.history.replaceState(null, "", window.location.pathname);
          setTab("signin");
          setError(null);
          setRetryableError(false);
          setSuccessMsg(
            "Email verified! You can now sign in to your account."
          );
        } else if (hashError || errorCode) {
          const context =
            type === "recovery"
              ? "reset"
              : errorCode === "otp_expired" || type === "signup"
                ? "resend"
                : "oauth";
          const classified = classifySupabaseAuthError(
            { code: errorCode || hashError, message: hashError || errorCode },
            context
          );
          setError(classified.message);
          setRetryableError(classified.retryable);
          if (classified.code === "EXPIRED_VERIFICATION_LINK") {
            setCanResendVerification(true);
          }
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

  const executeAuthSubmit = async () => {
    setError(null);
    setRetryableError(false);
    setSuccessMsg(null);
    setCanResendVerification(false);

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
          setError(
            "This password reset link is invalid. Please request a new one."
          );
          return;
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
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          setRetryableError(Boolean(json?.error?.details?.retryable));
          setError(
            json?.error?.message ||
              "This password reset link is invalid. Please request a new one."
          );
          return;
        }
        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", window.location.pathname);
        }
        setRecoveryToken(null);
        setPassword("");
        setConfirmPassword("");
        setTab("signin");
        setSuccessMsg(
          json.data?.message ||
            "Password updated successfully. You can now sign in."
        );
      } else if (tab === "signin") {
        const res = await fetch("/api/auth/signin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: trimmedEmail, password }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          setRetryableError(Boolean(json?.error?.details?.retryable));
          setCanResendVerification(
            Boolean(json?.error?.details?.needsEmailVerification)
          );
          setError(
            json?.error?.message ||
              "Authentication is temporarily unavailable. Please try again later or continue using Try BriefReady."
          );
          return;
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
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          setRetryableError(Boolean(json?.error?.details?.retryable));
          setError(
            json?.error?.message ||
              "We couldn't send your verification email. Please try again later."
          );
          return;
        }
        if (json.data.needsEmailVerification) {
          setCanResendVerification(true);
          setSuccessMsg(
            json.data.message ||
              "Account created! Check your inbox for the verification email before signing in."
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
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          setRetryableError(Boolean(json?.error?.details?.retryable));
          setError(
            json?.error?.message ||
              "We couldn't send your password reset email. Please try again later."
          );
          return;
        }
        setSuccessMsg(
          json.data.message ||
            "If an account exists for that email, a reset link has been sent."
        );
      }
    } catch (err) {
      const classified = classifySupabaseAuthError(err, "signin");
      setError(classified.message);
      setRetryableError(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || googleLoading) return;
    await executeAuthSubmit();
  };

  const handleGoogleSignIn = async () => {
    if (submitting || googleLoading) return;
    setError(null);
    setRetryableError(false);
    setSuccessMsg(null);
    setCanResendVerification(false);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setError("Unable to connect. Check your internet connection and try again.");
      setRetryableError(true);
      return;
    }

    const supabase = createSupabaseBrowserAuthClient(supabasePublicConfig);
    if (!supabase) {
      setError(
        "Authentication is temporarily unavailable. Please try again later or continue using Try BriefReady."
      );
      setRetryableError(true);
      return;
    }

    setGoogleLoading(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            prompt: "select_account",
          },
        },
      });
      if (oauthError) {
        const classified = classifySupabaseAuthError(oauthError, "oauth");
        setError(classified.message);
        setRetryableError(classified.retryable);
        setGoogleLoading(false);
      }
    } catch (err) {
      const classified = classifySupabaseAuthError(err, "oauth");
      setError(classified.message);
      setRetryableError(true);
      setGoogleLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Enter your account email above first so we can resend the verification link.");
      return;
    }
    setResendingVerification(true);
    setError(null);
    setRetryableError(false);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setRetryableError(Boolean(json?.error?.details?.retryable));
        setError(
          json?.error?.message ||
            "We couldn't send your verification email. Please try again later."
        );
        return;
      }
      setSuccessMsg(
        json.data?.message ||
          "Verification email sent. Please check your inbox and spam folder."
      );
    } catch (err) {
      const classified = classifySupabaseAuthError(err, "resend");
      setError(classified.message);
      setRetryableError(true);
    } finally {
      setResendingVerification(false);
    }
  };

  const handleTryGuest = () => {
    setAppUsageMode("guest");
    router.push("/dashboard");
  };

  const busy = submitting || googleLoading || resendingVerification;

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
                    disabled={busy}
                    onClick={() => {
                      setTab(item.key);
                      setError(null);
                      setRetryableError(false);
                      setSuccessMsg(null);
                      setCanResendVerification(false);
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

          <CardContent className="pt-5 space-y-4">
            {supabaseConfigured === false && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 space-y-1">
                <p className="font-medium">
                  Authentication service is temporarily unavailable
                </p>
                <p className="text-amber-800">
                  Supabase Auth configuration is incomplete on this environment. You can continue working locally using{" "}
                  <strong>Try BriefReady</strong> below without losing any local projects.
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {tab === "signup" && (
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
                      disabled={busy}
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
                      disabled={busy}
                    />
                  </div>
                </div>
              )}

              {tab === "forgot" && (
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#64748B] leading-relaxed">
                  <span className="font-medium text-[#1E293B]">Note:</span>{" "}
                  Password reset emails follow Supabase&apos;s hourly rate limit
                  (2 emails/hour on the default mailer, or higher with custom
                  SMTP) and a 60-second cooldown between requests. If the limit
                  is reached, wait and retry, sign in with Google, or update your
                  password in <strong>Account Profile</strong> while signed in.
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
                        disabled={busy}
                        onClick={() => {
                          setTab("forgot");
                          setError(null);
                          setRetryableError(false);
                          setSuccessMsg(null);
                          setCanResendVerification(false);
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
                      disabled={busy}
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
                      disabled={busy}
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
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                  {(retryableError || canResendVerification) && (
                    <div className="flex flex-wrap items-center gap-2 pl-6">
                      {retryableError && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void executeAuthSubmit()}
                          className="inline-flex items-center gap-1 font-medium text-red-900 underline hover:no-underline cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Retry
                        </button>
                      )}
                      {canResendVerification && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleResendVerification()}
                          className="inline-flex items-center gap-1 font-medium text-[#2563EB] underline hover:no-underline cursor-pointer"
                        >
                          {resendingVerification
                            ? "Sending verification email..."
                            : "Resend verification email"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {successMsg && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 space-y-1.5">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{successMsg}</span>
                  </div>
                  {canResendVerification && tab === "signin" && (
                    <div className="pl-6">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleResendVerification()}
                        className="font-medium text-emerald-900 underline hover:no-underline cursor-pointer"
                      >
                        {resendingVerification
                          ? "Resending..."
                          : "Didn't receive the email? Resend verification email"}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={busy || supabaseConfigured === false}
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
            </form>

            {(tab === "signin" || tab === "signup") && (
              <>
                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[#E2E8F0]" />
                  <span className="mx-3 shrink-0 text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
                    OR
                  </span>
                  <div className="flex-grow border-t border-[#E2E8F0]" />
                </div>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={busy || supabaseConfigured === false}
                  onClick={() => void handleGoogleSignIn()}
                >
                  {googleLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Connecting to Google...
                    </>
                  ) : (
                    <>
                      <GoogleBrandIcon />
                      Continue with Google
                    </>
                  )}
                </Button>
              </>
            )}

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
