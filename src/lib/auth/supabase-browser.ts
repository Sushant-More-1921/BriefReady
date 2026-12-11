"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface PublicSupabaseConfig {
  url: string | null;
  anonKey: string | null;
}

export function getPublicSupabaseConfig(
  override?: PublicSupabaseConfig | null
): PublicSupabaseConfig {
  const url =
    override?.url?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    null;
  const anonKey =
    override?.anonKey?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    null;

  return { url, anonKey };
}

export function createSupabaseBrowserAuthClient(
  override?: PublicSupabaseConfig | null
): SupabaseClient | null {
  const { url, anonKey } = getPublicSupabaseConfig(override);
  if (
    !url ||
    !anonKey ||
    anonKey === "your_supabase_anon_key_here" ||
    anonKey.includes("REPLACE")
  ) {
    return null;
  }

  return createClient(url, anonKey, {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
