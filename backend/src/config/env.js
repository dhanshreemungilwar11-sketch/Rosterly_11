// Environment configuration. Every secret comes from the environment; nothing is hardcoded.
import 'dotenv/config';

const str = (name, fallback) => {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
};
const int = (name, fallback) => {
  const v = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(v) ? v : fallback;
};
const bool = (name, fallback) => {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
};

const nodeEnv = str('NODE_ENV', 'development');

export const env = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: int('PORT', 5000),
  databaseUrl: str('DATABASE_URL', ''),
  jwtSecret: str('JWT_SECRET', ''),
  jwtExpiresIn: str('JWT_EXPIRES_IN', '8h'),
  bcryptRounds: int('BCRYPT_ROUNDS', 12),
  corsOrigins: str('CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  allowSelfRegistration: bool('ALLOW_SELF_REGISTRATION', true),
  requestBodyLimit: str('REQUEST_BODY_LIMIT', '2mb'),
  logRequests: bool('LOG_REQUESTS', nodeEnv !== 'test'),
  loginMaxAttempts: int('LOGIN_MAX_ATTEMPTS', 8),
  loginWindowMinutes: int('LOGIN_WINDOW_MINUTES', 15),
};

/** Fail fast on configuration that would make the server insecure or unusable. */
export function assertEnv() {
  const problems = [];
  if (!env.databaseUrl) problems.push('DATABASE_URL is not set');
  if (!env.jwtSecret) problems.push('JWT_SECRET is not set');
  else if (env.jwtSecret.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
  if (env.isProduction && env.jwtSecret && /change[-_ ]?me|example|secret123/i.test(env.jwtSecret)) {
    problems.push('JWT_SECRET still looks like the example value');
  }
  if (problems.length) {
    const err = new Error(`Invalid configuration:\n  - ${problems.join('\n  - ')}\nCopy backend/.env.example to backend/.env and fill it in.`);
    err.code = 'CONFIG';
    throw err;
  }
}

/** Parse a mysql://user:pass@host:port/db URL into driver options. */
export function parseDatabaseUrl(url = env.databaseUrl) {
  const u = new URL(url);
  if (!/^mysql|mariadb/.test(u.protocol.replace(':', ''))) throw new Error('DATABASE_URL must start with mysql://');
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ''),
    connectionLimit: Number(u.searchParams.get('connection_limit') || 10),
  };
}
