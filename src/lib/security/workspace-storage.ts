export const WORKSPACE_STORAGE_KEY = "briefready_workspace_user";

export interface StoredWorkspaceUser {
  id: string;
  email: string;
}

export function getStoredWorkspaceUser(): StoredWorkspaceUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredWorkspaceUser>;
    if (
      typeof parsed.id === "string" &&
      parsed.id.length > 0 &&
      typeof parsed.email === "string" &&
      parsed.email.length > 0
    ) {
      return { id: parsed.id, email: parsed.email };
    }
    return null;
  } catch {
    return null;
  }
}

export function setStoredWorkspaceUser(user: StoredWorkspaceUser): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

export async function restoreOrInitWorkspaceSession(): Promise<{
  ok: boolean;
  user?: StoredWorkspaceUser;
  error?: { code?: string; message: string };
}> {
  const stored = getStoredWorkspaceUser();
  const headers: Record<string, string> = {};
  if (stored?.email) {
    headers["x-briefready-workspace-email"] = stored.email;
  }

  const res = await fetch("/api/auth/session", { headers });
  const json = await res.json();
  if (!res.ok || !json.success) {
    return {
      ok: false,
      error: {
        code: json?.error?.code as string | undefined,
        message:
          (json?.error?.message as string) ||
          "Unable to initialize workspace session.",
      },
    };
  }

  const user = json.data?.user as StoredWorkspaceUser | undefined;
  if (user?.id && user?.email) {
    setStoredWorkspaceUser(user);
  }
  return { ok: true, user };
}
