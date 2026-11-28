import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import net from 'node:net';
import test from 'node:test';
import { createApplication } from './app';
import { getCommerceDbPool } from './infrastructure/database/pgPool';

function createTestToken(payload: { sub: string; email: string; role: string }): string {
  const secret =
    process.env.JWT_ACCESS_SECRET || 'nexus_super_secret_jwt_access_key_min_32_chars_local_dev';
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + 3600,
    }),
  ).toString('base64url');

  const signingInput = `${header}.${body}`;
  const signature = crypto.createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}

async function isPortOpen(port: number, host = '127.0.0.1', timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      settled = true;
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(false);
      }
    });
    socket.once('error', () => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(false);
      }
    });
    socket.connect(port, host);
  });
}

test('🎯 [COMMERCE ANALYTICS] Live SQL GROUP BY, SUM(total_amount), COUNT(status) & Seller IDOR Isolation', async (t) => {
  const isDbLive = await isPortOpen(5434);
  assert.ok(isDbLive, 'PostgreSQL nexus_commerce_db (port 5434) phải đang chạy.');

  const pool = getCommerceDbPool();
  const sellerA = `seller-analytics-a-${Date.now()}`;
  const sellerB = `seller-analytics-b-${Date.now()}`;
  const buyerId = `buyer-analytics-${Date.now()}`;
  const createdIds: string[] = [];

  const adminToken = createTestToken({
    sub: 'admin-analytics',
    email: 'admin@nexus.test',
    role: 'ADMIN',
  });
  const buyerToken = createTestToken({ sub: buyerId, email: 'buyer@nexus.test', role: 'BUYER' });
  const sellerAToken = createTestToken({
    sub: sellerA,
    email: 'sellera@nexus.test',
    role: 'SELLER',
  });

  const todayVn = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const todayMidday = new Date(`${todayVn}T12:00:00.000+07:00`);
  const prevPeriodDate = new Date(todayMidday.getTime() - 10 * 86400000);

  const insertOrder = async (opts: {
    id: string;
    code: string;
    sellerId: string;
    totalAmount: number;
    status: string;
    createdAt: Date;
  }) => {
    createdIds.push(opts.id);
    await pool.query(
      `INSERT INTO commerce_orders (
        id, order_code, buyer_id, seller_id, total_amount, status, shipping_address, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, '{"fullName":"Test"}'::jsonb, $7, $7)`,
      [opts.id, opts.code, buyerId, opts.sellerId, opts.totalAmount, opts.status, opts.createdAt],
    );
  };

  await insertOrder({
    id: `ord-ana-1-${Date.now()}`,
    code: `ORD-ANA-1-${Date.now()}`,
    sellerId: sellerA,
    totalAmount: 1000000,
    status: 'DELIVERED',
    createdAt: todayMidday,
  });
  await insertOrder({
    id: `ord-ana-2-${Date.now()}`,
    code: `ORD-ANA-2-${Date.now()}`,
    sellerId: sellerA,
    totalAmount: 500000,
    status: 'PAID',
    createdAt: todayMidday,
  });
  await insertOrder({
    id: `ord-ana-3-${Date.now()}`,
    code: `ORD-ANA-3-${Date.now()}`,
    sellerId: sellerA,
    totalAmount: 300000,
    status: 'REFUNDED',
    createdAt: todayMidday,
  });
  await insertOrder({
    id: `ord-ana-4-${Date.now()}`,
    code: `ORD-ANA-4-${Date.now()}`,
    sellerId: sellerA,
    totalAmount: 200000,
    status: 'CANCELLED',
    createdAt: todayMidday,
  });
  await insertOrder({
    id: `ord-ana-prev-${Date.now()}`,
    code: `ORD-ANA-P-${Date.now()}`,
    sellerId: sellerA,
    totalAmount: 600000,
    status: 'DELIVERED',
    createdAt: prevPeriodDate,
  });
  // Đơn của Seller B để kiểm tra isolation
  await insertOrder({
    id: `ord-ana-b-${Date.now()}`,
    code: `ORD-ANA-B-${Date.now()}`,
    sellerId: sellerB,
    totalAmount: 9900000,
    status: 'DELIVERED',
    createdAt: todayMidday,
  });

  t.after(async () => {
    if (createdIds.length > 0) {
      await pool.query('DELETE FROM commerce_orders WHERE id = ANY($1::varchar[])', [createdIds]);
    }
  });

  const app = createApplication();
  const server = await new Promise<any>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());

  await t.test(
    '1. RBAC: Chặn 401 khi thiếu token và 403 khi BUYER gọi Seller Analytics',
    async () => {
      const resNoAuth = await fetch(`${baseUrl}/api/v1/orders/seller/analytics`);
      assert.equal(resNoAuth.status, 401);

      const resBuyer = await fetch(`${baseUrl}/api/v1/orders/seller/analytics`, {
        headers: { Authorization: `Bearer ${buyerToken}` },
      });
      assert.equal(resBuyer.status, 403);
    },
  );

  await t.test(
    '2. Seller Analytics: Tính đúng SQL GROUP BY, SUM(total_amount), COUNT(status) & chống IDOR',
    async () => {
      const fromStr = todayVn;
      const toStr = todayVn;
      // Seller A cố tình truyền ?sellerId=sellerB nhưng backend phải ép theo token của Seller A
      const res = await fetch(
        `${baseUrl}/api/v1/orders/seller/analytics?from=${fromStr}&to=${toStr}&granularity=day&sellerId=${sellerB}`,
        {
          headers: { Authorization: `Bearer ${sellerAToken}` },
        },
      );
      assert.equal(res.status, 200);
      const json = JSON.parse(await res.text());
      assert.equal(json.success, true);
      assert.equal(json.data.sellerId, sellerA, 'Phải khóa đúng sellerId từ JWT chống IDOR');

      const { summary, statusBreakdown, rows } = json.data;
      // Seller A hôm nay: PAID (500k) + DELIVERED (1000k) = 1.500k gross; REFUNDED = 300k => net = 1.200k
      assert.equal(summary.totalOrders, 4);
      assert.equal(summary.completedOrders, 1);
      assert.equal(summary.cancelledOrders, 1);
      assert.equal(summary.refundedOrders, 1);
      assert.equal(summary.grossRevenue, 1500000);
      assert.equal(summary.refundedAmount, 300000);
      assert.equal(summary.netRevenue, 1200000);
      assert.equal(summary.cancelRefundRate, 50);

      const statusMap = new Map(statusBreakdown.map((s: any) => [s.status, s]));
      assert.equal((statusMap.get('DELIVERED') as any)?.count, 1);
      assert.equal((statusMap.get('PAID') as any)?.totalAmount, 500000);
      assert.equal((statusMap.get('REFUNDED') as any)?.count, 1);
      assert.equal((statusMap.get('CANCELLED') as any)?.count, 1);

      assert.equal(rows.length, 1);
      assert.equal(rows[0].period, todayVn);
      assert.equal(rows[0].netRevenue, 1200000);
      assert.equal(rows[0].cancelRefundRate, 50);
    },
  );

  await t.test('3. Seller Dashboard Summary: Trả đúng số liệu tổng hợp realtime', async () => {
    const res = await fetch(`${baseUrl}/api/v1/orders/seller/dashboard-summary`, {
      headers: { Authorization: `Bearer ${sellerAToken}` },
    });
    assert.equal(res.status, 200);
    const json = JSON.parse(await res.text());
    assert.equal(json.success, true);
    assert.equal(json.data.orders.todayCount, 4);
    assert.equal(json.data.orders.todayRevenue, 1500000);
    assert.equal(json.data.orders.totalOrders, 5);
    assert.equal(json.data.orders.totalNetRevenue, 1800000);
  });

  await t.test(
    '4. Admin Reports: Trả đầy đủ growth, statusBreakdown và zero-fill ngày trống',
    async () => {
      const threeDaysAgo = new Date(todayMidday.getTime() - 2 * 86400000)
        .toISOString()
        .slice(0, 10);
      const res = await fetch(
        `${baseUrl}/api/v1/orders/admin/reports?from=${threeDaysAgo}&to=${todayVn}&granularity=day`,
        {
          headers: { Authorization: `Bearer ${adminToken}` },
        },
      );
      assert.equal(res.status, 200);
      const json = JSON.parse(await res.text());
      assert.equal(json.success, true);
      assert.ok(Array.isArray(json.data.statusBreakdown));
      assert.ok(json.data.growth && typeof json.data.growth.revenueGrowthPercent === 'number');
      assert.equal(json.data.rows.length, 3, 'Phải zero-fill đủ 3 ngày liên tiếp cho biểu đồ');
    },
  );
});
