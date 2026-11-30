import { Pool } from 'pg';

function shouldEnableSsl(connectionString?: string): boolean {
  if (process.env.USER_DB_SSL === 'true' || process.env.DB_SSL === 'true') {
    return true;
  }
  if (!connectionString) return false;
  return /sslmode=(require|verify-ca|verify-full)/i.test(connectionString);
}

function sanitizeConnectionString(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('channel_binding');
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

/**
 * Create a PostgreSQL connection pool for user-service.
 * Supports USER_DB_URL (e.g. Neon Cloud) as well as discrete USER_DB_* variables.
 */
export function createUserDbPool(): Pool {
  const connectionString = process.env.USER_DB_URL?.trim();
  const max = Number(process.env.USER_DB_POOL_MAX || process.env.DB_POOL_MAX) || 10;
  const ssl = shouldEnableSsl(connectionString) ? { rejectUnauthorized: false } : undefined;

  if (connectionString) {
    return new Pool({
      connectionString: ssl ? sanitizeConnectionString(connectionString) : connectionString,
      ...(ssl ? { ssl: { rejectUnauthorized: true }, enableChannelBinding: true } : {}),
      max,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
  }

  const rawHost = process.env.USER_DB_HOST || process.env.DB_HOST || '127.0.0.1';
  const host = rawHost === 'localhost' ? '127.0.0.1' : rawHost;
  const port = Number(process.env.USER_DB_PORT || process.env.DB_PORT) || 5432;
  const user = process.env.USER_DB_USER || process.env.DB_USER || 'nexus_user';
  const password = process.env.USER_DB_PASSWORD || process.env.DB_PASSWORD || 'nexus_password';
  const database = process.env.USER_DB_NAME || process.env.DB_NAME || 'nexus_user_db';

  return new Pool({
    host,
    port,
    user,
    password,
    database,
    ...(ssl ? { ssl } : {}),
    max,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });
}
