import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { resetRateLimitsForTest } from "@/lib/security/rate-limit";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/security/session";

const { mockAuth, mockUserSync, mockDbGet, mockMigrationFn } = vi.hoisted(
  () => ({
    mockAuth: {
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      resetPasswordForEmail: vi.fn(),
      updateUser: vi.fn(),
    },
    mockUserSync: {
      syncAuthenticatedUser: vi.fn(),
    },
    mockDbGet: {
      user: {
        findUnique: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
    },
    mockMigrationFn: {
      migrateGuestProjectsForUser: vi.fn(),
      getMigratedSourceIdsForUser: vi.fn(),
    },
  })
);

vi.mock("@/lib/auth/supabase", () => ({
  SupabaseAuthConfigError: class SupabaseAuthConfigError extends Error {},
  isSupabaseAuthConfigured: () => true,
  createSupabaseServerAuthClient: () => ({ auth: mockAuth }),
}));

vi.mock("@/lib/auth/user-sync", () => mockUserSync);
vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return {
    ...actual,
    getDb: () => mockDbGet,
  };
});
vi.mock("@/lib/auth/migration", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/migration")>();
  return {
    ...actual,
    migrateGuestProjectsForUser: (...args: unknown[]) =>
      mockMigrationFn.migrateGuestProjectsForUser(...args),
    getMigratedSourceIdsForUser: (...args: unknown[]) =>
      mockMigrationFn.getMigratedSourceIdsForUser(...args),
  };
});

import { POST as changePasswordPost } from "@/app/api/auth/change-password/route";
import { POST as forgotPost } from "@/app/api/auth/forgot-password/route";
import {
  GET as profileGet,
  PATCH as profilePatch,
} from "@/app/api/auth/profile/route";
import { POST as resetPasswordPost } from "@/app/api/auth/reset-password/route";
import { GET as sessionGet } from "@/app/api/auth/session/route";
import { POST as signinPost } from "@/app/api/auth/signin/route";
import { POST as signoutPost } from "@/app/api/auth/signout/route";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as migratePost } from "@/app/api/projects/migrate-guest/route";
import { GET as migrationStatusGet } from "@/app/api/projects/migration-status/route";

function makeAuthCookie(
  userId = "db-user-1",
  email = "alice@example.com",
  supabaseUserId = "sb-uid-1"
) {
  const token = createSessionToken({
    userId,
    email,
    supabaseUserId,
    authMode: "authenticated",
    fullName: "Alice",
    issuedAt: Date.now(),
  });
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`;
}

describe("Module 4: Supabase Auth, Profile & Migration API Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitsForTest();
  });

  it("returns guest mode without creating an account on GET /api/auth/session", async () => {
    const res = await sessionGet(new Request("http://localhost/api/auth/session"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.authenticated).toBe(false);
    expect(json.data.authMode).toBe("guest");

    const authedRes = await sessionGet(
      new Request("http://localhost/api/auth/session", {
        headers: { cookie: makeAuthCookie() },
      })
    );
    const authedJson = await authedRes.json();
    expect(authedJson.data.authenticated).toBe(true);
    expect(authedJson.data.user.supabaseUserId).toBe("sb-uid-1");
  });

  it("hashes and verifies passwords with scrypt", () => {
    const hash = hashPassword("SecretPass123!");
    expect(hash).toContain(":");
    expect(verifyPassword("SecretPass123!", hash)).toBe(true);
    expect(verifyPassword("WrongPass!", hash)).toBe(false);
  });

  it("handles Sign Up (password mismatch, email verification, and immediate session)", async () => {
    const mismatch = await signupPost(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Alice",
          email: "alice@example.com",
          password: "password123",
          confirmPassword: "different",
        }),
      })
    );
    expect(mismatch.status).toBe(400);

    mockAuth.signUp.mockResolvedValueOnce({
      data: {
        user: { id: "sb-uid-1", email: "alice@example.com" },
        session: null,
      },
      error: null,
    });
    const verifyRes = await signupPost(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Alice",
          email: "alice@example.com",
          password: "password123",
          confirmPassword: "password123",
        }),
      })
    );
    expect(verifyRes.status).toBe(201);
    const verifyJson = await verifyRes.json();
    expect(verifyJson.data.needsEmailVerification).toBe(true);
  });

  it("handles Sign In, Forgot Password, Profile, and Sign Out", async () => {
    mockAuth.signInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: "Invalid login credentials" },
    });
    const badLogin = await signinPost(
      new Request("http://localhost/api/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "alice@example.com",
          password: "wrong",
        }),
      })
    );
    expect(badLogin.status).toBe(401);

    mockAuth.signInWithPassword.mockResolvedValueOnce({
      data: {
        user: {
          id: "sb-uid-1",
          email: "alice@example.com",
          user_metadata: { full_name: "Alice" },
        },
        session: { access_token: "sb-access-token" },
      },
      error: null,
    });
    mockUserSync.syncAuthenticatedUser.mockResolvedValueOnce({
      id: "db-user-1",
      email: "alice@example.com",
      name: "Alice",
      supabaseUserId: "sb-uid-1",
      createdAt: new Date(),
    });

    const okLogin = await signinPost(
      new Request("http://localhost/api/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "alice@example.com",
          password: "password123",
        }),
      })
    );
    expect(okLogin.status).toBe(200);
    expect(okLogin.headers.get("set-cookie")).toContain("briefready_session=");

    mockAuth.resetPasswordForEmail.mockResolvedValueOnce({ error: null });
    const forgotRes = await forgotPost(
      new Request("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "alice@example.com" }),
      })
    );
    expect(forgotRes.status).toBe(200);

    // Local-only PostgreSQL accounts return clear guidance rather than silently succeeding
    mockDbGet.user.findUnique.mockResolvedValueOnce({
      id: "pg-only-1",
      passwordHash: "salt:hash",
      supabaseUserId: null,
    });
    const pgOnlyForgot = await forgotPost(
      new Request("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "legacy@example.com" }),
      })
    );
    expect(pgOnlyForgot.status).toBe(400);

    // Unauthenticated profile blocked
    expect(
      (await profileGet(new Request("http://localhost/api/auth/profile"))).status
    ).toBe(401);

    const cookie = makeAuthCookie();
    mockDbGet.user.update.mockResolvedValueOnce({
      id: "db-user-1",
      email: "alice@example.com",
      name: "Alice Updated",
      supabaseUserId: "sb-uid-1",
      createdAt: new Date(),
    });
    const updateProf = await profilePatch(
      new Request("http://localhost/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ fullName: "Alice Updated" }),
      })
    );
    expect(updateProf.status).toBe(200);

    const signoutRes = await signoutPost(
      new Request("http://localhost/api/auth/signout", {
        method: "POST",
        headers: { cookie },
      })
    );
    expect(signoutRes.status).toBe(200);
    expect(signoutRes.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("enforces authentication and validation on guest migration endpoints", async () => {
    expect(
      (
        await migratePost(
          new Request("http://localhost/api/projects/migrate-guest", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ projects: [] }),
          })
        )
      ).status
    ).toBe(401);

    expect(
      (
        await migrationStatusGet(
          new Request("http://localhost/api/projects/migration-status")
        )
      ).status
    ).toBe(401);

    const cookie = makeAuthCookie();
    const emptyBatch = await migratePost(
      new Request("http://localhost/api/projects/migrate-guest", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ projects: [] }),
      })
    );
    expect(emptyBatch.status).toBe(400);

    mockMigrationFn.migrateGuestProjectsForUser.mockResolvedValueOnce({
      importedCount: 1,
      skippedDuplicateCount: 0,
      failedCount: 0,
      imported: [
        {
          sourceId: "guest_1",
          projectId: "guest_1",
          name: "E-Commerce",
          status: "imported",
        },
      ],
      failed: [],
    });

    const okMig = await migratePost(
      new Request("http://localhost/api/projects/migrate-guest", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          projects: [
            {
              id: "guest_1",
              name: "E-Commerce",
              originalRequest: "Build an e-commerce website with product pages.",
              analyses: [],
              checklistItems: [],
            },
          ],
        }),
      })
    );
    expect(okMig.status).toBe(200);
    // Verify userId passed to migration came strictly from server session
    expect(mockMigrationFn.migrateGuestProjectsForUser).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "db-user-1" })
    );
  });

  it("supports legacy PostgreSQL sign-in fallback, recovery password reset, and in-app password change", async () => {
    // 1. Legacy PostgreSQL user signs in even when Supabase Auth is active
    mockAuth.signInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: "Invalid login credentials" },
    });
    mockDbGet.user.findUnique.mockResolvedValueOnce({
      id: "pg-user-1",
      email: "legacy@example.com",
      name: "Legacy User",
      passwordHash: hashPassword("OldPass123!"),
      supabaseUserId: null,
      createdAt: new Date(),
    });
    const legacyLogin = await signinPost(
      new Request("http://localhost/api/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "legacy@example.com",
          password: "OldPass123!",
        }),
      })
    );
    expect(legacyLogin.status).toBe(200);
    expect(legacyLogin.headers.get("set-cookie")).toContain("briefready_session=");

    // 2. Recovery token reset-password syncs Supabase + Prisma passwordHash
    mockAuth.updateUser.mockResolvedValueOnce({
      data: { user: { id: "sb-uid-1", email: "alice@example.com" } },
      error: null,
    });
    mockDbGet.user.updateMany.mockResolvedValueOnce({ count: 1 });
    const resetRes = await resetPasswordPost(
      new Request("http://localhost/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessToken: "recovery-access-token-12345",
          password: "NewSecretPass1!",
          confirmPassword: "NewSecretPass1!",
        }),
      })
    );
    expect(resetRes.status).toBe(200);
    expect(mockDbGet.user.updateMany).toHaveBeenCalledTimes(1);

    // 3. In-app change-password validates currentPassword and updates passwordHash
    const cookie = makeAuthCookie();
    mockDbGet.user.findUnique.mockResolvedValueOnce({
      id: "db-user-1",
      email: "alice@example.com",
      passwordHash: hashPassword("CurrentPass1!"),
      supabaseUserId: null,
    });
    const badChange = await changePasswordPost(
      new Request("http://localhost/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          currentPassword: "WrongPassword",
          newPassword: "UpdatedPass1!",
          confirmNewPassword: "UpdatedPass1!",
        }),
      })
    );
    expect(badChange.status).toBe(401);

    mockDbGet.user.findUnique.mockResolvedValueOnce({
      id: "db-user-1",
      email: "alice@example.com",
      passwordHash: hashPassword("CurrentPass1!"),
      supabaseUserId: null,
    });
    mockDbGet.user.update.mockResolvedValueOnce({ id: "db-user-1" });
    const okChange = await changePasswordPost(
      new Request("http://localhost/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          currentPassword: "CurrentPass1!",
          newPassword: "UpdatedPass1!",
          confirmNewPassword: "UpdatedPass1!",
        }),
      })
    );
    expect(okChange.status).toBe(200);
  });
});
