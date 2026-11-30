import { Pool } from 'pg';

let poolInstance: Pool | null = null;

function shouldEnableSsl(connectionString?: string): boolean {
  if (process.env.FULFILLMENT_DB_SSL === 'true' || process.env.DB_SSL === 'true') {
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

export function getFulfillmentDbPool(): Pool {
  if (!poolInstance) {
    const connectionString = process.env.FULFILLMENT_DB_URL?.trim();
    const max = Number(process.env.FULFILLMENT_DB_POOL_MAX || process.env.DB_POOL_MAX) || 20;
    const ssl = shouldEnableSsl(connectionString) ? { rejectUnauthorized: false } : undefined;

    poolInstance = connectionString
      ? new Pool({
          connectionString: ssl ? sanitizeConnectionString(connectionString) : connectionString,
          ...(ssl ? { ssl: { rejectUnauthorized: true }, enableChannelBinding: true } : {}),
          max,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 5000,
        })
      : new Pool({
          host: process.env.FULFILLMENT_DB_HOST || 'localhost',
          port: Number(process.env.FULFILLMENT_DB_PORT) || 5436,
          user: process.env.FULFILLMENT_DB_USER || 'nexus_fulfillment',
          password: process.env.FULFILLMENT_DB_PASSWORD || 'nexus_password',
          database: process.env.FULFILLMENT_DB_NAME || 'nexus_fulfillment_db',
          ...(ssl ? { ssl } : {}),
          max,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 5000,
        });

    poolInstance.on('error', (err: Error) => {
      console.error('[Fulfillment DB Pool Error] Unexpected idle client error:', err.message);
    });
  }

  return poolInstance;
}
