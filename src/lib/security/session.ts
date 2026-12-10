import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "briefready_session";
export const SB_ACCESS_COOKIE_NAME = "briefready_sb_access";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export interface SessionPayload {
  userId: string;
  email: string;
  issuedAt: number;
  authMode?: "authenticated" | "workspace";
  supabaseUserId?: string;
  fullName?: string;
}

function getSigningSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured !== "replace-with-a-long-random-secret-string") {
    return configured;
  }
  const dbSecret = process.env.DATABASE_URL?.trim();
  if (dbSecret) {
    return createHmac("sha256", "briefready-session-derivation")
      .update(dbSecret)
      .digest("hex");
  }
  return "briefready-local-dev-signing-secret";
}

function signPayload(encodedPayload: string): string {
  return createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function createSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = signPayload(encoded);
  return `${encoded}.${signature}`;
}

export function verifySessionToken(
  token: string | undefined | null
): SessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;

  const expectedSig = signPayload(encoded);
  const sigBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (sigBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<SessionPayload>;
    if (
      typeof parsed.userId === "string" &&
      parsed.userId.length > 0 &&
      typeof parsed.email === "string" &&
      parsed.email.length > 0 &&
      typeof parsed.issuedAt === "number"
    ) {
      return {
        userId: parsed.userId,
        email: parsed.email,
        issuedAt: parsed.issuedAt,
        ...(parsed.authMode === "authenticated" || parsed.authMode === "workspace"
          ? { authMode: parsed.authMode }
          : {}),
        ...(typeof parsed.supabaseUserId === "string"
          ? { supabaseUserId: parsed.supabaseUserId }
          : {}),
        ...(typeof parsed.fullName === "string"
          ? { fullName: parsed.fullName }
          : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function getSessionFromCookies(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function parseCookieHeader(
  cookieHeader: string | null,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const segments = cookieHeader.split(";");
  for (const segment of segments) {
    const idx = segment.indexOf("=");
    if (idx === -1) continue;
    const key = segment.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(segment.slice(idx + 1).trim());
    }
  }
  return null;
}

export function getSessionFromRequest(req: Request): SessionPayload | null {
  const cookieToken = parseCookieHeader(
    req.headers.get("cookie"),
    SESSION_COOKIE_NAME
  );
  return verifySessionToken(cookieToken);
}

export function attachSessionCookie(
  res: NextResponse,
  payload: SessionPayload
): void {
  const token = createSessionToken(payload);
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function attachSupabaseAccessCookie(
  res: NextResponse,
  accessToken: string
): void {
  res.cookies.set(SB_ACCESS_COOKIE_NAME, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function getSupabaseAccessTokenFromRequest(req: Request): string | null {
  return parseCookieHeader(req.headers.get("cookie"), SB_ACCESS_COOKIE_NAME);
}

export function clearSessionCookies(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(SB_ACCESS_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
