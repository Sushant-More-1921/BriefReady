import type { ProjectDetailDTO, ProjectSummaryDTO } from "@/types/project";

export interface AuthSessionSnapshot {
  authenticated: boolean;
  isDemo: boolean;
  authMode: "authenticated" | "demo" | "guest";
  supabaseConfigured: boolean;
  supabasePublicConfig: {
    url: string | null;
    anonKey: string | null;
  } | null;
  user: {
    id: string;
    email: string;
    fullName: string;
    supabaseUserId?: string | null;
  } | null;
}

const SESSION_STORAGE_KEY = "briefready_auth_ui_v1";
const PAGE_CACHE_PREFIX = "briefready_page_v1:";
const SESSION_STORAGE_MAX_AGE_MS = 120_000;
const SESSION_REVALIDATE_AFTER_MS = 30_000;
const DEFAULT_PAGE_CACHE_MAX_AGE_MS = 180_000;

export interface ProjectFetchOutcome {
  status: number;
  project: ProjectDetailDTO | null;
  isDemo?: boolean;
  errorMessage?: string;
}

const memoryCache = new Map<string, unknown>();
let inFlightSessionPromise: Promise<AuthSessionSnapshot | null> | null = null;
let inFlightDashboardPrefetch: Promise<void> | null = null;
const inFlightProjectFetches = new Map<string, Promise<ProjectFetchOutcome>>();

interface StoredAuthSnapshot {
  snapshot: AuthSessionSnapshot;
  cachedAt: number;
}

interface StoredPageEnvelope<T> {
  value: T;
  cachedAt: number;
}

function readStoredSessionSnapshot(): StoredAuthSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthSnapshot>;
    if (
      parsed &&
      typeof parsed.cachedAt === "number" &&
      parsed.snapshot &&
      Date.now() - parsed.cachedAt < SESSION_STORAGE_MAX_AGE_MS
    ) {
      return { snapshot: parsed.snapshot, cachedAt: parsed.cachedAt };
    }
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    return null;
  } catch {
    return null;
  }
}

function writeStoredSessionSnapshot(snapshot: AuthSessionSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ snapshot, cachedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function readPersistedPageCache<T>(
  key: string,
  maxAgeMs = DEFAULT_PAGE_CACHE_MAX_AGE_MS
): { value: T; cachedAt: number } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${PAGE_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPageEnvelope<T>>;
    if (
      parsed &&
      typeof parsed.cachedAt === "number" &&
      parsed.value !== undefined &&
      Date.now() - parsed.cachedAt < maxAgeMs
    ) {
      return { value: parsed.value as T, cachedAt: parsed.cachedAt };
    }
    window.sessionStorage.removeItem(`${PAGE_CACHE_PREFIX}${key}`);
    return null;
  } catch {
    return null;
  }
}

export function writePersistedPageCache<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${PAGE_CACHE_PREFIX}${key}`,
      JSON.stringify({ value, cachedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getWorkspaceCache<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  const hit = memoryCache.get(key);
  return hit !== undefined ? (hit as T) : null;
}

export function setWorkspaceCache<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  memoryCache.set(key, value);
}

export function invalidateWorkspaceCache(prefix: string): void {
  if (typeof window === "undefined") return;
  if (prefix === "" || prefix.startsWith("auth:")) {
    inFlightSessionPromise = null;
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(`${PAGE_CACHE_PREFIX}${prefix}`)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

function fetchSessionFromServer(): Promise<AuthSessionSnapshot | null> {
  if (inFlightSessionPromise) {
    return inFlightSessionPromise;
  }

  inFlightSessionPromise = fetch("/api/auth/session")
    .then(async (res) => {
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json.data) {
        return null;
      }
      const isDemo = Boolean(json.data.isDemo);
      const authenticated = Boolean(json.data.authenticated);
      const snapshot: AuthSessionSnapshot = {
        authenticated,
        isDemo,
        authMode: authenticated ? "authenticated" : isDemo ? "demo" : "guest",
        supabaseConfigured: Boolean(json.data.supabaseConfigured),
        supabasePublicConfig:
          (json.data.supabasePublicConfig as {
            url: string | null;
            anonKey: string | null;
          } | null) ?? null,
        user:
          (authenticated || isDemo) && json.data.user
            ? (json.data.user as AuthSessionSnapshot["user"])
            : null,
      };
      setWorkspaceCache("auth:session-full", snapshot);
      setWorkspaceCache("auth:session", {
        user: snapshot.user,
        isDemo: snapshot.isDemo,
      });
      writeStoredSessionSnapshot(snapshot);
      return snapshot;
    })
    .catch(() => null)
    .finally(() => {
      inFlightSessionPromise = null;
    });

  return inFlightSessionPromise;
}

/**
 * Deduplicates concurrent /api/auth/session requests and serves a short-lived
 * sessionStorage snapshot on page reloads for instant UI resolution.
 */
export async function fetchAuthSessionOnce(): Promise<AuthSessionSnapshot | null> {
  if (typeof window === "undefined") return null;

  const cached = getWorkspaceCache<AuthSessionSnapshot>("auth:session-full");
  if (cached) return cached;

  const stored = readStoredSessionSnapshot();
  if (stored) {
    setWorkspaceCache("auth:session-full", stored.snapshot);
    setWorkspaceCache("auth:session", {
      user: stored.snapshot.user,
      isDemo: Boolean(stored.snapshot.isDemo),
    });
    if (Date.now() - stored.cachedAt > SESSION_REVALIDATE_AFTER_MS) {
      void fetchSessionFromServer();
    }
    return stored.snapshot;
  }

  return fetchSessionFromServer();
}

export function prefetchDashboardProjects(): void {
  if (typeof window === "undefined") return;
  if (
    getWorkspaceCache("dashboard:projects") ||
    readPersistedPageCache("dashboard:projects", 60_000) ||
    inFlightDashboardPrefetch
  ) {
    return;
  }
  const auth = getWorkspaceCache<{ user: unknown | null }>("auth:session");
  if (auth && auth.user === null) return;

  inFlightDashboardPrefetch = fetch("/api/projects")
    .then(async (res) => {
      if (!res.ok) return;
      const json = await res.json().catch(() => null);
      if (json?.success && Array.isArray(json.data?.projects)) {
        const payload = {
          isGuest: false,
          isDemo: Boolean(json.data.isDemo),
          projects: json.data.projects,
        };
        setWorkspaceCache("dashboard:projects", payload);
        setWorkspaceCache("dashboard:fetchedAt", Date.now());
        writePersistedPageCache("dashboard:projects", payload);
      }
    })
    .catch(() => {})
    .finally(() => {
      inFlightDashboardPrefetch = null;
    });
}

export function fetchProjectDetailOnce(
  projectId: string
): Promise<ProjectFetchOutcome> {
  const existing = inFlightProjectFetches.get(projectId);
  if (existing) return existing;

  const promise = fetch(`/api/projects/${projectId}`)
    .then(async (res): Promise<ProjectFetchOutcome> => {
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.data?.project) {
        const loaded = json.data.project as ProjectDetailDTO;
        const isDemo = Boolean(json.data.isDemo);
        setWorkspaceCache(`project:${projectId}`, loaded);
        setWorkspaceCache(`project-mode:${projectId}`, {
          isGuest: false,
          isDemo,
        });
        setWorkspaceCache(`project-fetched-at:${projectId}`, Date.now());
        writePersistedPageCache(`project:${projectId}`, loaded);
        writePersistedPageCache(`project-mode:${projectId}`, {
          isGuest: false,
          isDemo,
        });
        return { status: res.status, project: loaded, isDemo };
      }
      return {
        status: res.status,
        project: null,
        errorMessage: json?.error?.message,
      };
    })
    .catch((): ProjectFetchOutcome => ({
      status: 0,
      project: null,
      errorMessage: "Network error while loading project.",
    }))
    .finally(() => {
      inFlightProjectFetches.delete(projectId);
    });

  inFlightProjectFetches.set(projectId, promise);
  return promise;
}

export function prefetchProjectDetail(projectId: string): void {
  if (typeof window === "undefined" || !projectId) return;
  if (
    getWorkspaceCache(`project:${projectId}`) ||
    readPersistedPageCache(`project:${projectId}`, 60_000) ||
    inFlightProjectFetches.has(projectId)
  ) {
    return;
  }
  const auth = getWorkspaceCache<{ user: unknown | null }>("auth:session");
  if (auth && auth.user === null) return;

  void fetchProjectDetailOnce(projectId);
}

/**
 * Populates auth session, dashboard project list, and initial demo project
 * caches directly from POST /api/auth/demo so Demo Mode opens instantaneously
 * without follow-up API round-trips.
 */
export function primeDemoWorkspaceCache(data: {
  user?: {
    id: string;
    email: string;
    fullName: string;
    supabaseUserId?: string | null;
  } | null;
  projects?: ProjectSummaryDTO[];
  initialProject?: ProjectDetailDTO | null;
}): void {
  if (typeof window === "undefined") return;

  const existingSession =
    getWorkspaceCache<AuthSessionSnapshot>("auth:session-full") ??
    readStoredSessionSnapshot()?.snapshot ??
    null;

  invalidateWorkspaceCache("");

  if (data.user) {
    const snapshot: AuthSessionSnapshot = {
      authenticated: false,
      isDemo: true,
      authMode: "demo",
      supabaseConfigured: existingSession?.supabaseConfigured ?? false,
      supabasePublicConfig: existingSession?.supabasePublicConfig ?? null,
      user: {
        id: data.user.id,
        email: data.user.email,
        fullName: data.user.fullName || "Demo Account",
        supabaseUserId: null,
      },
    };
    setWorkspaceCache("auth:session-full", snapshot);
    setWorkspaceCache("auth:session", {
      user: snapshot.user,
      isDemo: true,
    });
    writeStoredSessionSnapshot(snapshot);
  }

  if (Array.isArray(data.projects)) {
    const dashPayload = {
      isGuest: false,
      isDemo: true,
      projects: data.projects,
    };
    setWorkspaceCache("dashboard:projects", dashPayload);
    setWorkspaceCache("dashboard:fetchedAt", Date.now());
    writePersistedPageCache("dashboard:projects", dashPayload);
  }

  if (data.initialProject) {
    const p = data.initialProject;
    setWorkspaceCache(`project:${p.id}`, p);
    setWorkspaceCache(`project-mode:${p.id}`, { isGuest: false, isDemo: true });
    setWorkspaceCache(`project-fetched-at:${p.id}`, Date.now());
    writePersistedPageCache(`project:${p.id}`, p);
    writePersistedPageCache(`project-mode:${p.id}`, {
      isGuest: false,
      isDemo: true,
    });
  }
}
