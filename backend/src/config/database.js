
// Prisma client (Prisma 7 + MariaDB/MySQL driver adapter).
import { PrismaClient } from '@prisma/client';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { env, parseDatabaseUrl } from './env.js';

let client = null;

export function createPrisma(url = env.databaseUrl) {
  const cfg = parseDatabaseUrl(url);

  const adapter = new PrismaMariaDb({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    connectionLimit: cfg.connectionLimit,
    timezone: 'Z',
    allowPublicKeyRetrieval: true,
    ssl: env.isProduction ? true : undefined,
  });

  return new PrismaClient({
    adapter,
    log: env.isProduction ? ['error'] : ['warn', 'error'],
  });
}

export function getPrisma() {
  if (!client) client = createPrisma();
  return client;
}

export async function disconnectPrisma() {
  if (client) {
    await client.$disconnect();
    client = null;
  }
}
