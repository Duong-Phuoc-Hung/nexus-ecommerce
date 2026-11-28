import assert from 'node:assert/strict';
import test from 'node:test';
import { createApplication } from '../src/app';
import { InMemoryAuctionRepository } from '../src/infrastructure/repositories/InMemoryAuctionRepository';
import { Auction, AuctionStatus } from '../src/domain/entities/Auction';

test('GET /api/v1/auctions/summary aggregates auction counts and completed auctions by period', async (t) => {
  process.env.SKIP_REDIS_HEALTHCHECK = 'true';
  process.env.DISABLE_AUCTION_WORKER = 'true';

  const repo = new InMemoryAuctionRepository();
  const endedTime = new Date();
  await repo.create(
    new Auction({
      id: 'auc-ended-summary-1',
      productId: 'prod-1',
      sellerId: 'seller-sum-1',
      title: 'Ended Auction',
      startingPrice: 100000,
      currentHighestBid: 150000,
      highestBidderId: 'buyer-1',
      bidIncrement: 10000,
      status: AuctionStatus.ENDED,
      startTime: new Date(endedTime.getTime() - 7200000),
      endTime: endedTime,
      actualEndTime: endedTime,
    }),
  );

  const app = createApplication(undefined, repo);
  const server = await new Promise<any>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());

  const today = new Date(endedTime.getTime() + 7 * 3600000).toISOString().slice(0, 10);
  const res = await fetch(
    `${baseUrl}/api/v1/auctions/summary?from=${today}&to=${today}&granularity=day`,
  );
  assert.equal(res.status, 200);
  const json = JSON.parse(await res.text());
  assert.equal(json.success, true);
  assert.equal(json.data.active, 1);
  assert.equal(json.data.ended, 1);
  assert.equal(json.data.completedInRange, 1);
  assert.equal(json.data.completedByPeriod[today], 1);
});
