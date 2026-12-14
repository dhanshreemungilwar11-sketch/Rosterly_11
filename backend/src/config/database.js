// Prisma client (Prisma 7 + MariaDB/MySQL driver adapter). One shared instance per process.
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
    // Dates are DATE columns; keep them timezone-free.
    timezone: 'Z',
    // MySQL 8 with caching_sha2_password over a non-TLS local connection.
    allowPublicKeyRetrieval: true,
  });
  return new PrismaClient({ adapter, log: env.isProduction ? ['error'] : ['warn', 'error'] });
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
