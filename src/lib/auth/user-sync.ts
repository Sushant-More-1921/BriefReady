import type { PrismaClient } from "@/generated/prisma/client";
import { AccountConflictError } from "@/lib/auth/errors";
import { getDb } from "@/lib/db";

export interface SyncedAuthUser {
  id: string;
  email: string;
  name: string;
  supabaseUserId: string;
  createdAt: Date;
}

/**
 * Resolves or provisions a BriefReady User row using Supabase's user ID as
 * the strict source of truth. Never automatically merges existing accounts
 * solely on matching email addresses.
 */
export async function syncAuthenticatedUser(
  params: {
    supabaseUserId: string;
    email: string;
    fullName?: string | null;
    emailVerified?: boolean;
  },
  db: PrismaClient = getDb()
): Promise<SyncedAuthUser> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanName = params.fullName?.trim() || "BriefReady User";

  const bySupabaseId = await db.user.findUnique({
    where: { supabaseUserId: params.supabaseUserId },
    select: {
      id: true,
      email: true,
      name: true,
      supabaseUserId: true,
      createdAt: true,
    },
  });

  if (bySupabaseId) {
    if (bySupabaseId.email !== normalizedEmail) {
      const updated = await db.user.update({
        where: { id: bySupabaseId.id },
        data: { email: normalizedEmail },
        select: {
          id: true,
          email: true,
          name: true,
          supabaseUserId: true,
          createdAt: true,
        },
      });
      return { ...updated, supabaseUserId: params.supabaseUserId };
    }
    return { ...bySupabaseId, supabaseUserId: params.supabaseUserId };
  }

  const byEmail = await db.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      name: true,
      supabaseUserId: true,
      createdAt: true,
    },
  });

  if (byEmail) {
    // Only link an unlinked pre-Supabase row when Supabase verified the email;
    // never merge rows that already belong to another Supabase user ID.
    if (!byEmail.supabaseUserId && params.emailVerified) {
      const linked = await db.user.update({
        where: { id: byEmail.id },
        data: {
          supabaseUserId: params.supabaseUserId,
          ...(params.fullName?.trim() ? { name: cleanName } : {}),
        },
        select: {
          id: true,
          email: true,
          name: true,
          supabaseUserId: true,
          createdAt: true,
        },
      });
      return { ...linked, supabaseUserId: params.supabaseUserId };
    }

    throw new AccountConflictError(
      "An account with this email is already registered under a different authentication identity. Please sign in with your original method."
    );
  }

  const created = await db.user.create({
    data: {
      email: normalizedEmail,
      name: cleanName,
      supabaseUserId: params.supabaseUserId,
    },
    select: {
      id: true,
      email: true,
      name: true,
      supabaseUserId: true,
      createdAt: true,
    },
  });

  return { ...created, supabaseUserId: params.supabaseUserId };
}
