#!/usr/bin/env node

/**
 * =============================================================================
 * Project Nexus - Cloud PostgreSQL Migration Runner (Neon / Render / Remote PG)
 * Chạy toàn bộ file V*.sql của 7 Core Services lên Cloud PostgreSQL mà KHÔNG cần
 * Docker hay psql cài trên máy.
 *
 * Cách dùng:
 *   Cách 1 (Khuyên dùng - Chỉ 1 URL gốc từ Neon):
 *     Set NEON_BASE_URL="postgresql://user:pass@ep-xxx.neon.tech/neondb?sslmode=require"
 *     Script tự tạo 7 database (nếu chưa có) và chạy toàn bộ migration.
 *
 *   Cách 2 (Từng URL riêng cho mỗi service):
 *     Set USER_DB_URL, CATALOG_DB_URL, COMMERCE_DB_URL, AUCTION_DB_URL,
 *         FULFILLMENT_DB_URL, NOTIFICATION_DB_URL, CHAT_DB_URL.
 *
 *   Tuỳ chọn: --env=.env.cloud để nạp biến môi trường từ file riêng.
 *   Tuỳ chọn: --status để kiểm tra migration mà không ghi vào database.
 *   Tuỳ chọn: --skip-demo-accounts để bỏ qua tài khoản demo khi chạy trên production.
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');

const envArg = process.argv.find((a) => a.startsWith('--env='));
const statusOnly = process.argv.includes('--status');
const skipDemoAccounts = process.argv.includes('--skip-demo-accounts');
const demoAccountsFile = 'V3__seed_demo_accounts.sql';
const customEnvPath = envArg
  ? path.resolve(process.cwd(), envArg.slice('--env='.length))
  : process.env.CLOUD_ENV_FILE
    ? path.resolve(process.cwd(), process.env.CLOUD_ENV_FILE)
    : path.join(__dirname, '..', '.env.cloud');

if (fs.existsSync(customEnvPath)) {
  require('dotenv').config({ path: customEnvPath, override: true });
}

const pgPath = require.resolve('pg', {
  paths: [path.join(__dirname, '..', 'backend', 'user-service'), path.join(__dirname, '..')],
});
const { Client } = require(pgPath);

const SERVICES_CONFIG = [
  {
    name: 'user-service',
    envKeys: ['USER_DB_URL'],
    db: 'nexus_user_db',
    dir: path.join(__dirname, '..', 'backend', 'user-service', 'prisma'),
  },
  {
    name: 'catalog-service',
    envKeys: ['CATALOG_DB_URL'],
    db: 'nexus_catalog_db',
    dir: path.join(__dirname, '..', 'backend', 'catalog-service', 'prisma'),
  },
  {
    name: 'commerce-service',
    envKeys: ['COMMERCE_DB_URL'],
    db: 'nexus_commerce_db',
    dir: path.join(__dirname, '..', 'backend', 'commerce-service', 'prisma'),
  },
  {
    name: 'auction-service',
    envKeys: ['AUCTION_DB_URL'],
    db: 'nexus_auction_db',
    dir: path.join(__dirname, '..', 'backend', 'auction-service', 'prisma'),
  },
  {
    name: 'fulfillment-service',
    envKeys: ['FULFILLMENT_DB_URL'],
    db: 'nexus_fulfillment_db',
    dir: path.join(__dirname, '..', 'backend', 'fulfillment-service', 'prisma'),
  },
  {
    name: 'notification-service',
    envKeys: ['NOTIFICATION_DB_URL', 'NOTIFICATION_DATABASE_URL'],
    db: 'nexus_notification_db',
    dir: path.join(__dirname, '..', 'backend', 'notification-service', 'prisma'),
  },
  {
    name: 'chat-service',
    envKeys: ['CHAT_DB_URL'],
    db: 'nexus_chat_db',
    dir: path.join(__dirname, '..', 'backend', 'chat-service', 'prisma'),
  },
];

function needsSsl(connectionString) {
  if (process.env.DB_SSL === 'true') return true;
  if (/sslmode=(require|verify-ca|verify-full)/i.test(connectionString)) return true;
  try {
    const parsed = new URL(connectionString);
    return !['localhost', '127.0.0.1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function sanitizeConnectionStringForPg(connectionString) {
  try {
    const parsed = new URL(connectionString);
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('channel_binding');
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

function createPgClient(connectionString) {
  const useSsl = needsSsl(connectionString);
  const rejectUnauthorized = process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';
  const client = new Client({
    connectionString: useSsl ? sanitizeConnectionStringForPg(connectionString) : connectionString,
    connectionTimeoutMillis: 15000,
    ...(useSsl
      ? {
          ssl: { rejectUnauthorized },
          ...(rejectUnauthorized ? { enableChannelBinding: true } : {}),
        }
      : {}),
  });
  client.on('error', () => {});
  return client;
}

async function closePgClient(client) {
  await Promise.race([
    client.end().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ]);
}

function deriveServiceUrl(baseUrl, dbName) {
  const parsed = new URL(baseUrl);
  parsed.pathname = `/${dbName}`;
  return parsed.toString();
}

async function ensureDatabasesExist(baseUrl, dbNames) {
  const adminClient = createPgClient(baseUrl);
  try {
    await adminClient.connect();
    for (const dbName of dbNames) {
      if (!/^[a-z0-9_]+$/i.test(dbName)) {
        throw new Error(`Invalid database name: ${dbName}`);
      }
      const existing = await adminClient.query(
        'SELECT 1 FROM pg_database WHERE datname = $1 LIMIT 1',
        [dbName],
      );
      if (existing.rowCount === 0) {
        try {
          await adminClient.query(`CREATE DATABASE "${dbName}"`);
        } catch (err) {
          if (err.code !== '42P04') throw err;
        }
        console.log(`   🆕 Đã tạo database [${dbName}]`);
      } else {
        console.log(`   ℹ️ Database [${dbName}] đã tồn tại`);
      }
    }
  } finally {
    await closePgClient(adminClient);
  }
}

function getOrderedSqlFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('V') && f.endsWith('.sql'))
    .sort((a, b) => {
      const numA = parseInt(a.match(/^V(\d+)__/)?.[1] || '0', 10);
      const numB = parseInt(b.match(/^V(\d+)__/)?.[1] || '0', 10);
      return numA - numB || a.localeCompare(b);
    });
}

async function migrateService(svc, connectionString) {
  const action = statusOnly ? 'Kiểm tra' : 'Migrate';
  console.log(`\n📦 ${action} [${svc.name}] -> DB: [${svc.db}]`);
  if (!fs.existsSync(svc.dir)) {
    console.log(`   ⚠️ Không thấy thư mục ${svc.dir}, bỏ qua.`);
    return { applied: 0, skipped: 0, failed: 0 };
  }

  const sqlFiles = getOrderedSqlFiles(svc.dir);
  if (sqlFiles.length === 0) {
    console.log('   ℹ️ Không có file V*.sql nào.');
    return { applied: 0, skipped: 0, failed: 0 };
  }

  const client = createPgClient(connectionString);
  let applied = 0;
  let skipped = 0;
  let failed = 0;

  try {
    await client.connect();
    if (!statusOnly) {
      await client.query('SELECT pg_advisory_lock(1457569845)');
    }
    const {
      rows: [state],
    } = await client.query(`
      SELECT to_regclass('public._nexus_cloud_migrations') IS NOT NULL AS has_history,
             EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public'
                     AND tablename <> '_nexus_cloud_migrations') AS has_tables
    `);
    const appliedRows = state.has_history
      ? (await client.query('SELECT filename FROM public._nexus_cloud_migrations')).rows
      : [];
    const alreadyApplied = new Set(appliedRows.map((row) => row.filename));
    if (appliedRows.length === 0 && state.has_tables) {
      throw new Error(`DB ${svc.db} đã có bảng nhưng chưa có lịch sử migration.`);
    }

    const demoAccountsExcluded = skipDemoAccounts && svc.name === 'user-service';
    const selectedFiles = demoAccountsExcluded
      ? sqlFiles.filter((file) => file !== demoAccountsFile)
      : sqlFiles;
    if (demoAccountsExcluded) {
      const demoStatus = alreadyApplied.has(demoAccountsFile)
        ? 'đã được áp dụng trước đó'
        : 'được bỏ qua';
      console.log(`   ${demoAccountsFile}: ${demoStatus}.`);
    }

    if (statusOnly) {
      console.log(
        `   ${selectedFiles.filter((file) => alreadyApplied.has(file)).length}/${selectedFiles.length} migration đã chạy.`,
      );
      return { applied, skipped, failed };
    }

    if (demoAccountsExcluded) {
      await client.query("SET nexus.skip_demo_accounts = 'on'");
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS public._nexus_cloud_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    for (const file of selectedFiles) {
      if (alreadyApplied.has(file)) {
        console.log(`   ⏭️  Đã chạy trước đó: ${file}`);
        skipped++;
        continue;
      }

      // Some SQL files also run standalone with their own transaction wrapper.
      const sqlContent = fs
        .readFileSync(path.join(svc.dir, file), 'utf-8')
        .replace(/^\s*BEGIN\s*;([\s\S]*?)\bCOMMIT\s*;\s*$/i, '$1');
      try {
        await client.query('BEGIN');
        await client.query(sqlContent);
        await client.query('INSERT INTO public._nexus_cloud_migrations (filename) VALUES ($1)', [
          file,
        ]);
        await client.query('COMMIT');
        console.log(`   ✅ Thành công: ${file}`);
        applied++;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // ignore rollback errors
        }
        console.error(`   ❌ Thất bại tại ${file}: ${err.message}`);
        failed++;
        break;
      }
    }
  } finally {
    await closePgClient(client);
  }

  return { applied, skipped, failed };
}

async function main() {
  console.log('\n' + '='.repeat(80));
  console.log('🚀 [NEXUS CLOUD DB MIGRATION] MIGRATE 7 SERVICES LÊN NEON / CLOUD POSTGRESQL');
  console.log('='.repeat(80));

  const neonBaseUrl = process.env.NEON_BASE_URL?.trim();
  const explicitUrls = new Map();

  for (const svc of SERVICES_CONFIG) {
    const found = svc.envKeys.map((k) => process.env[k]?.trim()).find(Boolean);
    if (found) {
      explicitUrls.set(svc.name, found);
    }
  }

  if (!neonBaseUrl && explicitUrls.size === 0) {
    console.error('\n❌ Chưa có URL kết nối DB nào.');
    console.error(
      'Hãy set NEON_BASE_URL hoặc các biến *_DB_URL (trong .env.cloud hoặc env shell).',
    );
    process.exit(1);
  }

  if (neonBaseUrl && !statusOnly) {
    console.log('\n🔍 Đang kiểm tra / khởi tạo 7 database trên Neon...');
    const dbsToEnsure = SERVICES_CONFIG.filter((s) => !explicitUrls.has(s.name)).map((s) => s.db);
    if (dbsToEnsure.length > 0) {
      await ensureDatabasesExist(neonBaseUrl, dbsToEnsure);
    }
  }

  let totalApplied = 0;
  let totalSkipped = 0;
  let totalFailed = 0;

  for (const svc of SERVICES_CONFIG) {
    const url =
      explicitUrls.get(svc.name) || (neonBaseUrl ? deriveServiceUrl(neonBaseUrl, svc.db) : null);
    if (!url) {
      console.log(`\n⚠️ Bỏ qua [${svc.name}] vì chưa cấu hình ${svc.envKeys.join(' / ')}.`);
      continue;
    }

    try {
      const res = await migrateService(svc, url);
      totalApplied += res.applied;
      totalSkipped += res.skipped;
      totalFailed += res.failed;
    } catch (err) {
      if (statusOnly && err.code === '3D000') {
        console.log(`   Database [${svc.db}] chưa tồn tại.`);
        continue;
      }
      console.error(`   ❌ ${svc.name}: ${err.message}`);
      totalFailed++;
    }
  }

  if (statusOnly) {
    process.exitCode = totalFailed > 0 ? 1 : 0;
    return;
  }

  console.log('\n' + '='.repeat(80));
  console.log(
    `📊 KẾT QUẢ: ${totalApplied} file mới chạy | ${totalSkipped} bỏ qua (đã chạy) | ${totalFailed} lỗi`,
  );
  console.log('='.repeat(80));

  if (totalFailed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('❌ Lỗi nghiêm trọng:', err.message);
  process.exit(1);
});
