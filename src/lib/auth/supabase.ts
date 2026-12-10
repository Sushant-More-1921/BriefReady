import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export class SupabaseAuthConfigError extends Error {
  constructor(
    message = "Supabase Auth is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env."
  ) {
    super(message);
    this.name = "SupabaseAuthConfigError";
  }
}

function inferSupabaseUrlFromDatabase(): string | null {
  const dbUrl = process.env.DATABASE_URL || process.env.DIRECT_URL || "";
  const match = dbUrl.match(/postgres\.([a-z0-9]+)/i);
  if (match && match[1]) {
    return `https://${match[1]}.supabase.co`;
  }
  return null;
}

export function getSupabaseConfig(): {
  url: string | null;
  anonKey: string | null;
} {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    process.env.SUPABASE_URL?.trim() ||
    inferSupabaseUrlFromDatabase();
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    null;

  return { url, anonKey };
}

export function isSupabaseAuthConfigured(): boolean {
  const { url, anonKey } = getSupabaseConfig();
  return Boolean(
    url &&
      anonKey &&
      anonKey !== "your_supabase_anon_key_here" &&
      !anonKey.includes("REPLACE")
  );
}

export function createSupabaseServerAuthClient(
  accessToken?: string
): SupabaseClient {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey || !isSupabaseAuthConfigured()) {
    throw new SupabaseAuthConfigError();
  }

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    ...(accessToken
      ? {
          global: {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        }
      : {}),
  });
}
