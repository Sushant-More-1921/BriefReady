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

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return false;
  return !PLACEHOLDER_DB_URLS.some((placeholder) =>
    url.startsWith(placeholder)
  );
}

const PRISMA_SCHEMA_VERSION = 3;

const globalForPrisma = globalThis as unknown as {
  __briefreadyPrisma?: PrismaClient;
  __briefreadyPrismaVersion?: number;
  __briefreadyPool?: Pool;
};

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
    globalForPrisma.__briefreadyPool = new Pool({
      connectionString,
      max: 5,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
      allowExitOnIdle: true,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    });
  }
  const adapter = new PrismaPg(globalForPrisma.__briefreadyPool);
  const client = new PrismaClient({ adapter });
  globalForPrisma.__briefreadyPrisma = client;
  globalForPrisma.__briefreadyPrismaVersion = PRISMA_SCHEMA_VERSION;
  return client;
}
