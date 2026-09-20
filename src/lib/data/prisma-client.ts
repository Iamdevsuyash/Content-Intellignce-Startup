import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { __sitarePrisma?: PrismaClient };

export function getPrismaClient(): PrismaClient {
  if (globalForPrisma.__sitarePrisma) return globalForPrisma.__sitarePrisma;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const adapter = new PrismaPg({ connectionString });
  const client = new PrismaClient({ adapter });
  if (process.env.NODE_ENV !== "production") globalForPrisma.__sitarePrisma = client;
  return client;
}
