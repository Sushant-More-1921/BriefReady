import type { PrismaClient } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";

export interface SyncedAuthUser {
  id: string;
  email: string;
  name: string;
  supabaseUserId: string;
  createdAt: Date;
}

/**
 * Links an authenticated Supabase user to a BriefReady User row.
 * Prioritizes supabaseUserId; if not linked yet, safely attaches to an
 * unlinked legacy row with the same verified email.
 */
export async function syncAuthenticatedUser(
  params: {
    supabaseUserId: string;
    email: string;
    fullName?: string | null;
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

  if (byEmail && !byEmail.supabaseUserId) {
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
