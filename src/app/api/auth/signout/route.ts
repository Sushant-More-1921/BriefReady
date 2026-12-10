import {
  createSupabaseServerAuthClient,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase";
import { apiSuccess } from "@/lib/security/api-response";
import {
  clearSessionCookies,
  getSupabaseAccessTokenFromRequest,
} from "@/lib/security/session";

export async function POST(req: Request) {
  const accessToken = getSupabaseAccessTokenFromRequest(req);
  if (accessToken && isSupabaseAuthConfigured()) {
    try {
      const supabase = createSupabaseServerAuthClient(accessToken);
      await supabase.auth.signOut();
    } catch {
      // Proceed to clear local session cookies regardless
    }
  }

  const res = apiSuccess({ signedOut: true });
  clearSessionCookies(res);
  return res;
}
