import { Pool } from 'pg';

let sharedPool: Pool | null = null;

function shouldEnableSsl(connectionString?: string): boolean {
  if (process.env.NOTIFICATION_DB_SSL === 'true' || process.env.DB_SSL === 'true') {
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

export function getNotificationPool(): Pool {
  if (sharedPool) return sharedPool;

  const explicitUrl =
    process.env.NOTIFICATION_DB_URL?.trim() || process.env.NOTIFICATION_DATABASE_URL?.trim();
  const hasDiscreteHost = Boolean(process.env.NOTIFICATION_DB_HOST?.trim());
  const connectionString =
    explicitUrl || (!hasDiscreteHost ? process.env.DATABASE_URL?.trim() : undefined);
  const max = Number(process.env.NOTIFICATION_DB_POOL_MAX || process.env.DB_POOL_MAX) || 10;
  const ssl = shouldEnableSsl(connectionString) ? { rejectUnauthorized: false } : undefined;

  if (connectionString) {
    sharedPool = new Pool({
      connectionString: ssl ? sanitizeConnectionString(connectionString) : connectionString,
      ...(ssl ? { ssl: { rejectUnauthorized: true }, enableChannelBinding: true } : {}),
      max,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
  } else {
    const rawHost = process.env.NOTIFICATION_DB_HOST || process.env.DB_HOST || '127.0.0.1';
    const host = rawHost === 'localhost' ? '127.0.0.1' : rawHost;
    const port = Number(process.env.NOTIFICATION_DB_PORT || 5437);
    const user = process.env.NOTIFICATION_DB_USER || process.env.DB_USER || 'nexus_user';
    const password =
      process.env.NOTIFICATION_DB_PASSWORD || process.env.DB_PASSWORD || 'nexus_password';
    const database = process.env.NOTIFICATION_DB_NAME || 'nexus_notification_db';

    sharedPool = new Pool({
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

  sharedPool.on('error', (err: Error) => {
    console.error('[NotificationService Pool Error]:', err.message);
  });

  return sharedPool;
}
