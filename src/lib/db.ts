import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function resolveDatabaseUrl(): string | undefined {
  return (
    process.env.DATABASE_URL_POOLED ??
    process.env.POSTGRES_PRISMA_URL ??
    process.env.DATABASE_URL
  );
}

export function isDatabaseConfigured(): boolean {
  const url = resolveDatabaseUrl();
  return Boolean(url && !url.includes("USER:PASSWORD"));
}

/**
 * Lazy PrismaClient getter safe for Next.js build-time module evaluation on Vercel
 * even when DATABASE_URL is not yet provisioned.
 */
export function getPrisma(): PrismaClient {
  if (!globalForPrisma.prisma) {
    const url = resolveDatabaseUrl();
    globalForPrisma.prisma = new PrismaClient({
      ...(url ? { datasources: { db: { url } } } : {}),
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });
  }
  return globalForPrisma.prisma;
}
