import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { createApplication } from './app';

function createTestToken(payload: { sub: string; email: string; role: string }): string {
  const secret =
    process.env.JWT_ACCESS_SECRET || 'nexus_super_secret_jwt_access_key_min_32_chars_local_dev';
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = Buffer.from(JSON.stringify({ ...payload, iat: now, exp: now + 3600 })).toString(
    'base64url',
  );
  const signingInput = `${header}.${body}`;
  const signature = crypto.createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}

test('GET /api/v1/support/analytics/sla enforces RBAC and returns SLA metrics by period', async (t) => {
  const prevInMemory = process.env.USE_IN_MEMORY_DB;
  process.env.USE_IN_MEMORY_DB = 'true';
  t.after(() => {
    if (prevInMemory === undefined) delete process.env.USE_IN_MEMORY_DB;
    else process.env.USE_IN_MEMORY_DB = prevInMemory;
  });

  const app = createApplication();
  const server = await new Promise<any>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());

  const adminToken = createTestToken({
    sub: 'admin-sla',
    email: 'admin@nexus.test',
    role: 'ADMIN',
  });
  const supportToken = createTestToken({
    sub: 'staff-sla',
    email: 'staff@nexus.test',
    role: 'SUPPORT_STAFF',
  });
  const buyerToken = createTestToken({
    sub: 'buyer-sla',
    email: 'buyer@nexus.test',
    role: 'BUYER',
  });

  const noAuthRes = await fetch(`${baseUrl}/api/v1/support/analytics/sla`);
  assert.equal(noAuthRes.status, 401);

  const buyerRes = await fetch(`${baseUrl}/api/v1/support/analytics/sla?orderId=ORD-1`, {
    headers: { Authorization: `Bearer ${buyerToken}` },
  });
  assert.equal(
    buyerRes.status,
    403,
    'BUYER không được phép xem thống kê SLA toàn sàn dù truyền orderId',
  );

  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const threeDaysAgo = new Date(Date.now() + 7 * 3600000 - 2 * 86400000).toISOString().slice(0, 10);

  for (const token of [adminToken, supportToken]) {
    const res = await fetch(
      `${baseUrl}/api/v1/support/analytics/sla?from=${threeDaysAgo}&to=${today}&granularity=day`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    assert.equal(res.status, 200);
    const json = JSON.parse(await res.text());
    assert.equal(json.success, true);
    assert.equal(json.data.rows.length, 3);
    assert.equal(typeof json.data.summary.avgHandlingMinutes, 'number');
    assert.equal(typeof json.data.summary.slaComplianceRate, 'number');
  }
});
