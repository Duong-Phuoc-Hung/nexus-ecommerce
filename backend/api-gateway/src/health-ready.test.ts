import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApplication } from './app';

async function startTestGateway() {
  const app = createApplication();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('Gateway /health/ready returns 503 DEGRADED when Auction Redis is DOWN and 200 UP when UP', async () => {
  const originalAuctionEnv = process.env.AUCTION_SERVICE_URL;
  let redisHealthy = false;

  const mockAuction = http.createServer((req, res) => {
    if (req.url === '/health/redis') {
      res.statusCode = redisHealthy ? 200 : 503;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ status: redisHealthy ? 'UP' : 'DOWN' }));
      return;
    }
    res.statusCode = 404;
    res.end();
  });

  await new Promise<void>((resolve) => mockAuction.listen(0, '127.0.0.1', resolve));
  const auctionPort = (mockAuction.address() as AddressInfo).port;
  process.env.AUCTION_SERVICE_URL = `http://127.0.0.1:${auctionPort}`;

  const gw = await startTestGateway();
  try {
    const liveness = await fetch(`${gw.baseUrl}/health`);
    assert.equal(liveness.status, 200);

    const downReady = await fetch(`${gw.baseUrl}/health/ready`);
    assert.equal(downReady.status, 503);
    const downBody = (await downReady.json()) as any;
    assert.equal(downBody.status, 'DEGRADED');
    assert.equal(downBody.dependencies.auctionRedis.status, 'DOWN');

    redisHealthy = true;
    const upReady = await fetch(`${gw.baseUrl}/health/ready`);
    assert.equal(upReady.status, 200);
    const upBody = (await upReady.json()) as any;
    assert.equal(upBody.status, 'UP');
    assert.equal(upBody.dependencies.auctionRedis.status, 'UP');
  } finally {
    if (originalAuctionEnv === undefined) {
      delete process.env.AUCTION_SERVICE_URL;
    } else {
      process.env.AUCTION_SERVICE_URL = originalAuctionEnv;
    }
    await gw.close();
    await new Promise<void>((resolve) => mockAuction.close(() => resolve()));
  }
});
