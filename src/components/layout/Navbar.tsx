"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Plus, UserCheck, X } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  restoreOrInitWorkspaceSession,
  setStoredWorkspaceUser,
} from "@/lib/security/workspace-storage";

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
  const [userEmail, setUserEmail] = React.useState<string | null>(null);
  const [showWorkspaceModal, setShowWorkspaceModal] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [emailInput, setEmailInput] = React.useState("");
  const [switching, setSwitching] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    restoreOrInitWorkspaceSession()
      .then((result) => {
        if (active && result.ok && result.user?.email) {
          setUserEmail(result.user.email);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSwitchWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) return;
    setSwitching(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailInput.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Could not switch workspace.");
      }
      if (json.data?.user?.id && json.data?.user?.email) {
        setStoredWorkspaceUser(json.data.user);
      }
      setUserEmail(json.data.user.email);
      setShowWorkspaceModal(false);
      setEmailInput("");
      window.location.reload();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to switch workspace."
      );
    } finally {
      setSwitching(false);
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
            {userEmail && (
              <button
                type="button"
                onClick={() => setShowWorkspaceModal(true)}
                className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs text-[#64748B] hover:text-[#1E293B] cursor-pointer"
                title="Switch workspace email"
              >
                <UserCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                <span className="max-w-[160px] truncate">{userEmail}</span>
              </button>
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
            {userEmail && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowWorkspaceModal(true);
                }}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <UserCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                <span className="truncate">{userEmail}</span>
              </button>
            )}
          </div>
        )}
      </header>

      {showWorkspaceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
            <div className="flex items-start gap-2.5">
              <BrandLogo variant="icon" size="sm" className="mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-[#1E293B]">
                  Workspace Identity
                </h3>
                <p className="mt-1 text-xs text-[#64748B]">
                  Enter your email to open or create an email-backed workspace.
                </p>
              </div>
            </div>
            <form onSubmit={handleSwitchWorkspace} className="space-y-3">
              <Input
                type="email"
                required
                placeholder="you@company.com"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
              />
              {error && <p className="text-xs text-red-600">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowWorkspaceModal(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={switching}
                >
                  {switching ? "Switching..." : "Switch"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
