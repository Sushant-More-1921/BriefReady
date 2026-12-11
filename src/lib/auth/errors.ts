export type AuthOperationContext =
  | "signin"
  | "signup"
  | "forgot"
  | "reset"
  | "resend"
  | "oauth"
  | "change-password";

export interface ClassifiedAuthError {
  code: string;
  message: string;
  status: number;
  retryable: boolean;
  needsEmailVerification?: boolean;
}

export class AccountConflictError extends Error {
  constructor(
    message = "An account with this email already exists using a different authentication method."
  ) {
    super(message);
    this.name = "AccountConflictError";
  }
}

interface SupabaseLikeError {
  message?: string;
  code?: string;
  status?: number;
  name?: string;
}

function asSupabaseError(err: unknown): SupabaseLikeError {
  if (err && typeof err === "object") {
    const obj = err as Record<string, unknown>;
    return {
      message: typeof obj.message === "string" ? obj.message : undefined,
      code: typeof obj.code === "string" ? obj.code : undefined,
      status: typeof obj.status === "number" ? obj.status : undefined,
      name: typeof obj.name === "string" ? obj.name : undefined,
    };
  }
  if (typeof err === "string") {
    return { message: err };
  }
  return {};
}

export function isNetworkConnectionError(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  const info = asSupabaseError(err);
  const msg = (info.message || "").toLowerCase();
  return (
    msg.includes("fetch failed") ||
    msg.includes("network") ||
    msg.includes("failed to fetch") ||
    msg.includes("econnrefused") ||
    msg.includes("etimedout") ||
    msg.includes("enotfound") ||
    msg.includes("eai_again") ||
    msg.includes("socket hang up") ||
    msg.includes("aborted")
  );
}

/**
 * Maps Supabase Auth, Resend/SMTP delivery, rate-limit, OAuth, and network errors
 * into consistent, user-friendly messages without exposing internal credentials or traces.
 */
export function classifySupabaseAuthError(
  err: unknown,
  context: AuthOperationContext
): ClassifiedAuthError {
  const info = asSupabaseError(err);
  const rawMessage = (info.message || "").toLowerCase();
  const rawCode = (info.code || "").toLowerCase();
  const status = info.status;

  if (isNetworkConnectionError(err)) {
    return {
      code: "NETWORK_UNAVAILABLE",
      message: "Unable to connect. Check your internet connection and try again.",
      status: 503,
      retryable: true,
    };
  }

  // Email sending rate limits (Resend / Supabase Auth)
  if (
    rawCode === "over_email_send_rate_limit" ||
    rawCode === "over_request_rate_limit" ||
    status === 429 ||
    rawMessage.includes("email rate limit") ||
    rawMessage.includes("rate limit") ||
    rawMessage.includes("too many requests") ||
    rawMessage.includes("security purposes")
  ) {
    return {
      code: "EMAIL_RATE_LIMITED",
      message: "We've reached the email sending limit. Please try again later.",
      status: 429,
      retryable: true,
    };
  }

  // OAuth cancellation or failure
  if (context === "oauth") {
    if (
      rawCode === "access_denied" ||
      rawMessage.includes("access_denied") ||
      rawMessage.includes("cancelled") ||
      rawMessage.includes("canceled") ||
      rawMessage.includes("user denied")
    ) {
      return {
        code: "OAUTH_CANCELLED",
        message:
          "Google Sign-In was cancelled. You can try again whenever you're ready.",
        status: 400,
        retryable: true,
      };
    }
    return {
      code: "OAUTH_FAILED",
      message:
        "Google Sign-In couldn't be completed. Please try again or use email/password.",
      status: 400,
      retryable: true,
    };
  }

  // Verification / reset token errors
  if (
    rawCode === "otp_expired" ||
    rawMessage.includes("token has expired") ||
    rawMessage.includes("link is invalid or has expired") ||
    rawMessage.includes("expired")
  ) {
    if (context === "reset") {
      return {
        code: "INVALID_RESET_LINK",
        message:
          "This password reset link is invalid. Please request a new one.",
        status: 400,
        retryable: false,
      };
    }
    return {
      code: "EXPIRED_VERIFICATION_LINK",
      message:
        "This verification link has expired. Please request a new verification email.",
      status: 400,
      retryable: true,
    };
  }

  if (
    context === "reset" &&
    (rawCode === "bad_jwt" ||
      rawMessage.includes("invalid") ||
      rawMessage.includes("session_not_found") ||
      status === 401 ||
      status === 403)
  ) {
    return {
      code: "INVALID_RESET_LINK",
      message: "This password reset link is invalid. Please request a new one.",
      status: 400,
      retryable: false,
    };
  }

  // Email not confirmed
  if (
    rawCode === "email_not_confirmed" ||
    rawMessage.includes("email not confirmed")
  ) {
    return {
      code: "EMAIL_NOT_CONFIRMED",
      message:
        "Please verify your email address before signing in. You can request a new verification email below.",
      status: 403,
      retryable: true,
      needsEmailVerification: true,
    };
  }

  // Existing user on Sign Up
  if (
    context === "signup" &&
    (rawCode === "user_already_exists" ||
      rawCode === "email_exists" ||
      rawMessage.includes("already registered") ||
      rawMessage.includes("already exists"))
  ) {
    return {
      code: "ACCOUNT_EXISTS",
      message: "An account with this email already exists. Please sign in.",
      status: 409,
      retryable: false,
    };
  }

  // Invalid login credentials
  if (
    rawCode === "invalid_credentials" ||
    rawMessage.includes("invalid login credentials") ||
    rawMessage.includes("invalid email or password")
  ) {
    return {
      code: "INVALID_CREDENTIALS",
      message:
        "Invalid email or password. Please check your details and try again.",
      status: 401,
      retryable: false,
    };
  }

  // Weak password validation from Supabase
  if (
    rawCode === "weak_password" ||
    rawMessage.includes("password should be at least") ||
    rawMessage.includes("different from the old password")
  ) {
    return {
      code: "WEAK_PASSWORD",
      message:
        info.message ||
        "Please choose a stronger password that meets the minimum requirements.",
      status: 400,
      retryable: false,
    };
  }

  // Resend / SMTP / Mailer delivery failure
  const looksLikeEmailDeliveryError =
    rawMessage.includes("smtp") ||
    rawMessage.includes("resend") ||
    rawMessage.includes("mailer") ||
    rawMessage.includes("sending confirmation") ||
    rawMessage.includes("sending recovery") ||
    rawMessage.includes("sending email") ||
    rawMessage.includes("error sending") ||
    rawCode.includes("smtp") ||
    rawCode.includes("mail");

  if (looksLikeEmailDeliveryError) {
    if (context === "forgot") {
      return {
        code: "RESET_EMAIL_FAILED",
        message:
          "We couldn't send your password reset email. Please try again later.",
        status: 502,
        retryable: true,
      };
    }
    return {
      code: "VERIFICATION_EMAIL_FAILED",
      message:
        "We couldn't send your verification email. Please try again later.",
      status: 502,
      retryable: true,
    };
  }

  // Supabase Auth service down / unavailable (5xx or config missing)
  if (
    (status !== undefined && status >= 500) ||
    rawCode === "unexpected_failure" ||
    rawMessage.includes("service unavailable") ||
    rawMessage.includes("bad gateway")
  ) {
    if (context === "signup" || context === "forgot" || context === "resend") {
      return {
        code: "AUTH_AND_EMAIL_UNAVAILABLE",
        message:
          "We're currently unable to authenticate your account or send verification emails. Please try again later or continue using Try BriefReady.",
        status: 503,
        retryable: true,
      };
    }
    return {
      code: "AUTH_UNAVAILABLE",
      message:
        "Authentication is temporarily unavailable. Please try again later or continue using Try BriefReady.",
      status: 503,
      retryable: true,
    };
  }

  if (context === "forgot") {
    return {
      code: "RESET_EMAIL_FAILED",
      message:
        "We couldn't send your password reset email. Please try again later.",
      status: 400,
      retryable: true,
    };
  }

  if (context === "signup" || context === "resend") {
    return {
      code: "VERIFICATION_EMAIL_FAILED",
      message:
        "We couldn't send your verification email. Please try again later.",
      status: 400,
      retryable: true,
    };
  }

  return {
    code: "AUTH_UNAVAILABLE",
    message:
      "Authentication is temporarily unavailable. Please try again later or continue using Try BriefReady.",
    status: 503,
    retryable: true,
  };
}

/**
 * Guards against open redirects by allowing only relative app paths.
 */
export function sanitizeLocalRedirectPath(
  nextPath: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!nextPath || typeof nextPath !== "string") return fallback;
  const trimmed = nextPath.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("://") ||
    trimmed.includes("\\")
  ) {
    return fallback;
  }
  return trimmed;
}
