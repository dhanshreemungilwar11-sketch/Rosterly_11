// Applies prisma/migrations/*/migration.sql without Prisma's native schema engine.
//
// Use this only where `npx prisma migrate deploy` can't run (e.g. a network that blocks
// Prisma's engine download). It records each migration in `_prisma_migrations` exactly
// like Prisma does (same table, same sha256 checksum), so `prisma migrate deploy` run
// later on the same database sees the migrations as already applied.
//
//   node scripts/migrate-offline.js           apply pending migrations
//   node scripts/migrate-offline.js --reset   drop every table first (development / tests only)
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import mariadb from 'mariadb';
import { parseDatabaseUrl } from '../src/config/env.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(here, '../prisma/migrations');

export async function migrateOffline({ url = process.env.DATABASE_URL, reset = false, log = console.log } = {}) {
  if (!url) throw new Error('DATABASE_URL is not set');
  const cfg = parseDatabaseUrl(url);
  if (reset && process.env.NODE_ENV === 'production') throw new Error('Refusing to --reset a production database');
  const conn = await mariadb.createConnection({ host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, multipleStatements: true, allowPublicKeyRetrieval: true });
  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${cfg.database}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.query(`USE \`${cfg.database}\``);
    if (reset) {
      const tables = await conn.query('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ?', [cfg.database]);
      await conn.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const { t } of tables) await conn.query(`DROP TABLE IF EXISTS \`${t}\``);
      await conn.query('SET FOREIGN_KEY_CHECKS = 1');
      log(`Dropped ${tables.length} tables in ${cfg.database}`);
    }
    await conn.query(`CREATE TABLE IF NOT EXISTS \`_prisma_migrations\` (
      \`id\` VARCHAR(36) PRIMARY KEY NOT NULL,
      \`checksum\` VARCHAR(64) NOT NULL,
      \`finished_at\` DATETIME(3),
      \`migration_name\` VARCHAR(255) NOT NULL,
      \`logs\` TEXT,
      \`rolled_back_at\` DATETIME(3),
      \`started_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`applied_steps_count\` INTEGER UNSIGNED NOT NULL DEFAULT 0
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    const applied = new Set((await conn.query('SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL')).map((r) => r.migration_name));
    const dirs = fs.readdirSync(migrationsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    let count = 0;
    for (const name of dirs) {
      if (applied.has(name)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, name, 'migration.sql'), 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');
      const id = crypto.randomUUID();
      await conn.query('INSERT INTO _prisma_migrations (id, checksum, migration_name, started_at, applied_steps_count) VALUES (?, ?, ?, NOW(3), 0)', [id, checksum, name]);
      await conn.query(sql);
      await conn.query('UPDATE _prisma_migrations SET finished_at = NOW(3), applied_steps_count = 1 WHERE id = ?', [id]);
      log(`Applied migration ${name}`);
      count++;
    }
    if (!count) log('No pending migrations');
    return count;
  } finally {
    await conn.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  migrateOffline({ reset: process.argv.includes('--reset') }).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
