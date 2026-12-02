import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { InMemoryAuctionRepository } from '../src/infrastructure/repositories/InMemoryAuctionRepository';
import { Auction, AuctionStatus } from '../src/domain/entities/Auction';
import { AuctionLifecycleWorker } from '../src/application/services/AuctionLifecycleWorker';
import { BuyNowUseCase } from '../src/application/use-cases/BuyNowUseCase';
import { IEventPublisher } from '../src/application/ports/IEventPublisher';
import {
  auctionRuntimeStore,
  PAYMENT_DEADLINE_MS,
} from '../src/infrastructure/state/AuctionRuntimeStore';

class SpyEventPublisher implements IEventPublisher {
  public readonly published: Array<{ eventName: string; payload: any }> = [];

  public async publish<T>(eventName: string, payload: T): Promise<void> {
    this.published.push({ eventName, payload });
  }
}

describe('TASK-AUC-01 & Mục 04: AuctionLifecycleWorker + BuyNowUseCase', () => {
  it('PAYMENT_DEADLINE_MS mặc định là 48 giờ', () => {
    assert.strictEqual(PAYMENT_DEADLINE_MS, 48 * 60 * 60 * 1000);
  });

  it('AuctionLifecycleWorker tự động chốt phiên hết giờ và phát event auction.settled.won', async () => {
    const repo = new InMemoryAuctionRepository();
    const publisher = new SpyEventPublisher();
    const now = new Date();
    const startTime = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    const endTime = new Date(now.getTime() - 1000);

    const auction = new Auction({
      id: 'auc_worker_won_01',
      productId: 'prod_01',
      sellerId: 'seller_01',
      title: 'Laptop Test',
      startingPrice: 1_000_000,
      bidIncrement: 100_000,
      currentHighestBid: 2_000_000,
      highestBidderId: 'buyer_01',
      startTime,
      endTime,
      status: AuctionStatus.ACTIVE,
    });
    await repo.create(auction);
    await repo.saveBid({
      id: 'bid_01',
      auctionId: auction.id,
      bidderId: 'buyer_01',
      amount: 2_000_000,
      bidTime: new Date(endTime.getTime() - 5000),
      isWinning: true,
    });

    const worker = new AuctionLifecycleWorker(repo, 15_000, publisher);
    const transitioned = await worker.tick(now);

    assert.strictEqual(transitioned, 1);
    assert.strictEqual(publisher.published.length, 1);
    assert.strictEqual(publisher.published[0].eventName, 'auction.settled.won');
    assert.deepStrictEqual(
      {
        auctionId: publisher.published[0].payload.auctionId,
        winnerId: publisher.published[0].payload.winnerId,
        sellerId: publisher.published[0].payload.sellerId,
        productId: publisher.published[0].payload.productId,
        finalPrice: publisher.published[0].payload.finalPrice,
      },
      {
        auctionId: 'auc_worker_won_01',
        winnerId: 'buyer_01',
        sellerId: 'seller_01',
        productId: 'prod_01',
        finalPrice: 2_000_000,
      },
    );
  });

  it('BuyNowUseCase phát event auction.settled.won ngay khi mua đứt', async () => {
    const repo = new InMemoryAuctionRepository();
    const publisher = new SpyEventPublisher();
    const now = new Date();

    const auction = new Auction({
      id: 'auc_buynow_event_01',
      productId: 'prod_02',
      sellerId: 'seller_02',
      title: 'Camera Test',
      startingPrice: 1_000_000,
      bidIncrement: 100_000,
      buyNowPrice: 5_000_000,
      currentHighestBid: 1_000_000,
      startTime: new Date(now.getTime() - 60_000),
      endTime: new Date(now.getTime() + 60 * 60 * 1000),
      status: AuctionStatus.ACTIVE,
    });
    await repo.create(auction);

    const useCase = new BuyNowUseCase(repo, publisher);
    const res = await useCase.execute({ auctionId: auction.id, buyerId: 'buyer_buynow' });

    assert.strictEqual(res.status, AuctionStatus.ENDED);
    assert.strictEqual(publisher.published.length, 1);
    assert.strictEqual(publisher.published[0].eventName, 'auction.settled.won');
    assert.strictEqual(publisher.published[0].payload.winnerId, 'buyer_buynow');
    assert.strictEqual(publisher.published[0].payload.finalPrice, 5_000_000);
  });

  it('Nhường quyền cho người về nhì và phát lại auction.settled.won khi người thắng quá hạn', async () => {
    const repo = new InMemoryAuctionRepository();
    const publisher = new SpyEventPublisher();
    const endedAt = new Date(Date.now() - PAYMENT_DEADLINE_MS - 60_000);

    const auction = new Auction({
      id: 'auc_runner_up_01',
      productId: 'prod_03',
      sellerId: 'seller_03',
      title: 'Watch Test',
      startingPrice: 1_000_000,
      bidIncrement: 100_000,
      currentHighestBid: 3_000_000,
      highestBidderId: 'buyer_first',
      startTime: new Date(endedAt.getTime() - 60 * 60 * 1000),
      endTime: endedAt,
      actualEndTime: endedAt,
      status: AuctionStatus.ENDED,
    });
    await repo.create(auction);
    await repo.saveBid({
      id: 'bid_r1',
      auctionId: auction.id,
      bidderId: 'buyer_second',
      amount: 2_500_000,
      bidTime: new Date(endedAt.getTime() - 20_000),
      isWinning: false,
    });
    await repo.saveBid({
      id: 'bid_r2',
      auctionId: auction.id,
      bidderId: 'buyer_first',
      amount: 3_000_000,
      bidTime: new Date(endedAt.getTime() - 10_000),
      isWinning: true,
    });

    const settledAt = endedAt.toISOString();
    const expiredDue = new Date(endedAt.getTime() + PAYMENT_DEADLINE_MS).toISOString();
    await repo.saveSettlement({
      auctionId: auction.id,
      winnerId: 'buyer_first',
      winningBidAmount: 3_000_000,
      paymentDeadline: new Date(expiredDue),
      status: 'PENDING_PAYMENT',
      settledAt: endedAt,
    });
    auctionRuntimeStore.setSettlement({
      auctionId: auction.id,
      outcome: 'WON',
      winnerId: 'buyer_first',
      finalPrice: 3_000_000,
      settledAt,
      paymentReadyAt: settledAt,
      paymentDueAt: expiredDue,
      paymentStatus: 'PENDING',
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      ({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { noOrder: true, paymentStatus: 'TIMEOUT' } }),
      }) as Response) as typeof fetch;

    try {
      const worker = new AuctionLifecycleWorker(repo, 15_000, publisher);
      const transitioned = await worker.tick(new Date());

      assert.strictEqual(transitioned, 1);
      const updatedSettlement = auctionRuntimeStore.getSettlement(auction.id);
      assert.strictEqual(updatedSettlement?.winnerId, 'buyer_second');
      assert.strictEqual(updatedSettlement?.finalPrice, 2_500_000);
      assert.strictEqual(updatedSettlement?.paymentStatus, 'PENDING');
      assert.strictEqual(updatedSettlement?.closedReason, 'RUNNER_UP_PROMOTED');

      assert.strictEqual(publisher.published.length, 1);
      assert.strictEqual(publisher.published[0].eventName, 'auction.settled.won');
      assert.strictEqual(publisher.published[0].payload.winnerId, 'buyer_second');
      assert.strictEqual(publisher.published[0].payload.finalPrice, 2_500_000);

      // Giả lập service restart bằng worker instance mới: danh sách bidder bị phạt vẫn còn trong DB settlement
      const persisted = await repo.findSettlementByAuctionId(auction.id);
      assert.deepStrictEqual(persisted?.penalizedBidderIds, ['buyer_first']);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
