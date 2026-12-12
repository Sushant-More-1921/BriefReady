import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

export class ProjectForbiddenError extends Error {
  constructor(message = "You do not have permission to access this project.") {
    super(message);
    this.name = "ProjectForbiddenError";
  }
}

export class ProjectNotFoundError extends Error {
  constructor(message = "Project not found.") {
    super(message);
    this.name = "ProjectNotFoundError";
  }
}

const PLACEHOLDER_DB_URLS = [
  "postgresql://johndoe:randompassword@localhost:5432/mydb",
  "postgresql://postgres:[YOUR-PASSWORD]@db.[YOUR-PROJECT-REF].supabase.co:5432/postgres",
];

function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return false;
  return !PLACEHOLDER_DB_URLS.some((placeholder) =>
    url.startsWith(placeholder)
  );
}

const PRISMA_SCHEMA_VERSION = 7;

const globalForPrisma = globalThis as unknown as {
  __briefreadyPrisma?: PrismaClient;
  __briefreadyPrismaVersion?: number;
  __briefreadyPool?: Pool;
  __briefreadyWarmPromise?: Promise<void> | null;
};

/**
 * Detaches the current pool/client so subsequent calls create a fresh pool
 * without forcefully terminating in-flight queries on concurrent requests.
 */
export function resetDbPool(): void {
  const oldPool = globalForPrisma.__briefreadyPool;
  globalForPrisma.__briefreadyPool = undefined;
  globalForPrisma.__briefreadyPrisma = undefined;
  globalForPrisma.__briefreadyPrismaVersion = undefined;
  globalForPrisma.__briefreadyWarmPromise = null;
  if (oldPool && oldPool.waitingCount === 0 && oldPool.totalCount === oldPool.idleCount) {
    void oldPool.end().catch(() => {});
  }
}

export function isTransientConnectionError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  if (code === "P1001" || code === "P1017" || code === "P2024" || code === "P2028") {
    return true;
  }
  const message =
    err instanceof Error ? err.message : String((err as { message?: unknown }).message ?? "");
  const msg = message.toLowerCase();
  return (
    msg.includes("timeout") ||
    msg.includes("econnreset") ||
    msg.includes("econnrefused") ||
    msg.includes("etimedout") ||
    msg.includes("connection terminated") ||
    msg.includes("connection ended") ||
    msg.includes("closed the connection") ||
    msg.includes("socket") ||
    msg.includes("broken pipe")
  );
}

export async function withDbRetry<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    if (!isTransientConnectionError(err)) {
      throw err;
    }
    resetDbPool();
    return await operation();
  }
}

export function getDb(): PrismaClient {
  if (typeof window !== "undefined") {
    throw new DatabaseConfigError(
      "Database client may only be accessed on the server."
    );
  }

  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString || !isDatabaseConfigured()) {
    throw new DatabaseConfigError(
      "DATABASE_URL is not configured. Set a valid Supabase PostgreSQL connection string in .env."
    );
  }

  const existing = globalForPrisma.__briefreadyPrisma;
  const isStaleClient =
    !existing ||
    globalForPrisma.__briefreadyPrismaVersion !== PRISMA_SCHEMA_VERSION ||
    !("languageAnalysis" in existing);

  if (!isStaleClient) {
    return existing;
  }

  if (!globalForPrisma.__briefreadyPool) {
    const needsSsl =
      connectionString.includes("supabase.com") ||
      connectionString.includes("supabase.co") ||
      connectionString.includes("sslmode=require");
    const pool = new Pool({
      connectionString,
      max: 1,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 30000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: true,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    });
    pool.on("error", () => {
      resetDbPool();
    });
    globalForPrisma.__briefreadyPool = pool;
  }
  const adapter = new PrismaPg(globalForPrisma.__briefreadyPool);
  const client = new PrismaClient({ adapter });
  globalForPrisma.__briefreadyPrisma = client;
  globalForPrisma.__briefreadyPrismaVersion = PRISMA_SCHEMA_VERSION;
  return client;
}

/**
 * Non-blocking warm-up so Supabase TLS + PgBouncer pool socket is established
 * before the user clicks Try Demo or opens a project workspace.
 */
export function warmDbPool(): void {
  if (typeof window !== "undefined" || !isDatabaseConfigured()) return;
  if (
    globalForPrisma.__briefreadyPool &&
    globalForPrisma.__briefreadyPool.totalCount > 0
  ) {
    return;
  }
  if (globalForPrisma.__briefreadyWarmPromise) return;
  try {
    getDb();
    const pool = globalForPrisma.__briefreadyPool;
    if (!pool) return;
    globalForPrisma.__briefreadyWarmPromise = pool
      .query("SELECT 1")
      .then(() => {})
      .catch(() => {})
      .finally(() => {
        globalForPrisma.__briefreadyWarmPromise = null;
      });
  } catch {
    // Ignore warm-up errors safely
  }
}
