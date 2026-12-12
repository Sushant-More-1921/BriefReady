"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogIn, LogOut, Menu, Plus, UserCheck, X } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  fetchAuthSessionOnce,
  getWorkspaceCache,
  invalidateWorkspaceCache,
  prefetchDashboardProjects,
  setWorkspaceCache,
} from "@/lib/cache/workspace-cache";
import { setAppUsageMode } from "@/lib/guest/storage";
import { useDelayedSkeleton } from "@/lib/use-delayed-skeleton";

interface AuthSessionUser {
  id: string;
  email: string;
  fullName: string;
  supabaseUserId?: string | null;
  createdAt?: string;
}

interface CachedSessionState {
  user: AuthSessionUser | null;
  isDemo?: boolean;
}

export function Navbar() {
  const pathname = usePathname();
  if (pathname.startsWith("/share")) {
    return (
      <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex h-15 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <BrandLogo variant="full" size="md" />
          </div>
          <span className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#64748B]">
            Client Brief Review
          </span>
        </div>
      </header>
    );
  }

  return <OwnerNavbar pathname={pathname} />;
}

function OwnerNavbar({ pathname }: { pathname: string }) {
  const router = useRouter();
  const cachedSession = getWorkspaceCache<CachedSessionState>("auth:session");
  const [authUser, setAuthUser] = React.useState<AuthSessionUser | null>(
    cachedSession && !cachedSession.isDemo ? cachedSession.user : null
  );
  const [isDemoMode, setIsDemoMode] = React.useState(
    Boolean(cachedSession?.isDemo)
  );
  const [sessionLoaded, setSessionLoaded] = React.useState(
    Boolean(cachedSession)
  );
  const showAuthSkeleton = useDelayedSkeleton(!sessionLoaded, 150);
  const [showProfileModal, setShowProfileModal] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [profileNameDraft, setProfileNameDraft] = React.useState(
    cachedSession?.user?.fullName ?? ""
  );
  const [profileCreatedAt, setProfileCreatedAt] = React.useState<string | null>(
    null
  );
  const [savingProfile, setSavingProfile] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const [showPasswordSection, setShowPasswordSection] = React.useState(false);
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmNewPassword, setConfirmNewPassword] = React.useState("");
  const [changingPassword, setChangingPassword] = React.useState(false);
  const [profileFeedback, setProfileFeedback] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  React.useEffect(() => {
    let active = true;
    void fetchAuthSessionOnce()
      .then((snapshot) => {
        if (!active) return;
        if (snapshot?.authenticated && snapshot.user) {
          setIsDemoMode(false);
          setAuthUser(snapshot.user);
          setProfileNameDraft(snapshot.user.fullName || "BriefReady User");
          setAppUsageMode("authenticated");
          prefetchDashboardProjects();
        } else if (snapshot?.isDemo) {
          setIsDemoMode(true);
          setAuthUser(null);
          prefetchDashboardProjects();
        } else {
          setIsDemoMode(false);
          setAuthUser(null);
        }
      })
      .finally(() => {
        if (active) setSessionLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  const openProfileModal = async () => {
    setProfileFeedback(null);
    setShowPasswordSection(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmNewPassword("");
    setShowProfileModal(true);
    try {
      const res = await fetch("/api/auth/profile");
      const json = await res.json();
      if (res.ok && json.success && json.data?.profile) {
        setProfileNameDraft(json.data.profile.fullName);
        setProfileCreatedAt(json.data.profile.createdAt);
      }
    } catch {
      // Non-fatal
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileNameDraft.trim().length < 2) {
      setProfileFeedback({
        type: "error",
        text: "Full name must be at least 2 characters.",
      });
      return;
    }
    setSavingProfile(true);
    setProfileFeedback(null);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: profileNameDraft.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed to update profile.");
      }
      invalidateWorkspaceCache("auth:session-full");
      setAuthUser((prev) => {
        const nextUser = prev
          ? { ...prev, fullName: json.data.profile.fullName }
          : null;
        setWorkspaceCache<CachedSessionState>("auth:session", {
          user: nextUser,
        });
        return nextUser;
      });
      setProfileFeedback({
        type: "success",
        text: "Profile updated.",
      });
    } catch (err) {
      setProfileFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (!currentPassword) {
      setProfileFeedback({
        type: "error",
        text: "Please enter your current password.",
      });
      return;
    }
    if (newPassword.length < 6) {
      setProfileFeedback({
        type: "error",
        text: "New password must be at least 6 characters.",
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setProfileFeedback({
        type: "error",
        text: "New passwords do not match.",
      });
      return;
    }
    setChangingPassword(true);
    setProfileFeedback(null);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmNewPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed to update password.");
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setShowPasswordSection(false);
      setProfileFeedback({
        type: "success",
        text: "Password updated successfully.",
      });
    } catch (err) {
      setProfileFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update password.",
      });
    } finally {
      setChangingPassword(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/signout", { method: "POST" });
      invalidateWorkspaceCache("");
      setAppUsageMode("guest");
      setIsDemoMode(false);
      setAuthUser(null);
      setShowProfileModal(false);
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const navLinks = [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/dashboard/new", label: "New Project" },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex h-15 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center">
              <BrandLogo variant="full" size="md" />
            </Link>

            <nav className="hidden sm:flex items-center gap-1">
              {navLinks.map((link) => {
                const isActive =
                  link.href === "/dashboard"
                    ? pathname === "/dashboard" ||
                      pathname.startsWith("/dashboard/projects")
                    : pathname === link.href;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onMouseEnter={() => {
                      if (link.href === "/dashboard" && (authUser || isDemoMode)) {
                        prefetchDashboardProjects();
                      }
                    }}
                    onFocus={() => {
                      if (link.href === "/dashboard" && (authUser || isDemoMode)) {
                        prefetchDashboardProjects();
                      }
                    }}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-[#F8FAFC] text-[#2563EB]"
                        : "text-[#64748B] hover:text-[#1E293B] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {!sessionLoaded ? (
              showAuthSkeleton ? (
                <div className="hidden md:flex items-center gap-2">
                  <div className="h-7 w-28 rounded-md bg-slate-100 animate-pulse" />
                </div>
              ) : null
            ) : isDemoMode ? (
              <div className="hidden md:flex items-center gap-2">
                <Badge variant="info">Demo Mode</Badge>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                >
                  {signingOut ? "Exiting..." : "Exit Demo"}
                </Button>
                <Link href="/auth">
                  <Button variant="outline" size="sm">
                    <LogIn className="h-3.5 w-3.5" />
                    Sign In
                  </Button>
                </Link>
              </div>
            ) : authUser ? (
              <button
                type="button"
                onClick={() => void openProfileModal()}
                className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs text-[#1E293B] hover:bg-slate-100 cursor-pointer"
                title="View profile and account settings"
              >
                <UserCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                <span className="max-w-[150px] truncate">
                  {authUser.fullName || authUser.email}
                </span>
              </button>
            ) : (
              <div className="hidden md:flex items-center gap-2">
                <Badge variant="outline">Guest Mode</Badge>
                <Link href="/auth">
                  <Button variant="outline" size="sm">
                    <LogIn className="h-3.5 w-3.5" />
                    Sign In
                  </Button>
                </Link>
              </div>
            )}

            <Link href="/dashboard/new" className="hidden sm:inline-flex">
              <Button variant="primary" size="sm">
                <Plus className="h-3.5 w-3.5" />
                New Project
              </Button>
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#64748B] hover:text-[#1E293B] sm:hidden cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-[#E2E8F0] bg-white px-4 py-3 sm:hidden space-y-2">
            {navLinks.map((link) => {
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`block rounded-md px-3 py-2 text-sm font-medium ${
                    isActive
                      ? "bg-[#F8FAFC] text-[#2563EB]"
                      : "text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#1E293B]"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
            {isDemoMode ? (
              <div className="space-y-1.5 border-t border-[#E2E8F0] pt-2">
                <div className="flex items-center justify-between px-3 py-1">
                  <Badge variant="info">Demo Mode</Badge>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleSignOut();
                    }}
                    className="text-xs font-medium text-[#64748B] hover:text-[#1E293B]"
                  >
                    Exit Demo
                  </button>
                </div>
                <Link
                  href="/auth"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[#2563EB] hover:bg-[#F8FAFC]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In
                </Link>
              </div>
            ) : authUser ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void openProfileModal();
                }}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs text-[#1E293B] hover:bg-[#F8FAFC]"
              >
                <UserCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                <span className="truncate">
                  {authUser.fullName || authUser.email}
                </span>
              </button>
            ) : (
              <Link
                href="/auth"
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[#2563EB] hover:bg-[#F8FAFC]"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In (Currently Guest Mode)
              </Link>
            )}
          </div>
        )}
      </header>

      {showProfileModal && authUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                <BrandLogo variant="icon" size="sm" className="mt-0.5" />
                <div>
                  <h3 className="text-base font-semibold text-[#1E293B]">
                    Account Profile
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    {authUser.supabaseUserId
                      ? "Authenticated via Supabase Auth"
                      : "Authenticated Account"}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setShowProfileModal(false)}
                aria-label="Close profile dialog"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#64748B]">
                  Full Name
                </label>
                <Input
                  value={profileNameDraft}
                  onChange={(e) => setProfileNameDraft(e.target.value)}
                  disabled={savingProfile}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#64748B]">
                  Email Address
                </label>
                <Input value={authUser.email} readOnly className="bg-[#F8FAFC]" />
              </div>

              {profileCreatedAt && (
                <p className="text-xs text-[#64748B]">
                  Account created:{" "}
                  {new Date(profileCreatedAt).toLocaleDateString()}
                </p>
              )}

              <div className="border-t border-[#E2E8F0] pt-3">
                <button
                  type="button"
                  onClick={() => setShowPasswordSection((prev) => !prev)}
                  className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                >
                  {showPasswordSection
                    ? "Hide Change Password"
                    : "Change Password"}
                </button>

                {showPasswordSection && (
                  <div className="mt-2.5 space-y-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                    <Input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                      disabled={changingPassword}
                    />
                    <Input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (min 6 chars)"
                      disabled={changingPassword}
                    />
                    <Input
                      type="password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Confirm new password"
                      disabled={changingPassword}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleChangePassword()}
                      disabled={changingPassword}
                      className="w-full"
                    >
                      {changingPassword
                        ? "Updating Password..."
                        : "Save New Password"}
                    </Button>
                  </div>
                )}
              </div>

              {profileFeedback && (
                <p
                  className={`rounded-md border px-3 py-1.5 text-xs ${
                    profileFeedback.type === "success"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-red-200 bg-red-50 text-red-800"
                  }`}
                >
                  {profileFeedback.text}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {signingOut ? "Signing out..." : "Sign Out"}
                </Button>

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowProfileModal(false)}
                  >
                    Close
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={savingProfile}
                  >
                    {savingProfile ? "Saving..." : "Update Profile"}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
