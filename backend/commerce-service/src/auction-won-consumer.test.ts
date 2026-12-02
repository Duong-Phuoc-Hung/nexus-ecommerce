import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AuctionWonConsumer,
  MAX_AUCTION_WON_RETRIES,
} from './infrastructure/messaging/AuctionWonConsumer';

test('TASK-COM-01: AuctionWonConsumer tự động tạo đơn PENDING_PAYMENT và đảm bảo idempotency', async () => {
  const queries: Array<{ sql: string; params?: any[] }> = [];
  let existingOrderId: string | null = null;

  const mockClient = {
    async query(sql: string, params?: any[]) {
      queries.push({ sql: sql.trim(), params });
      if (sql.includes('SELECT id FROM commerce_orders')) {
        return { rows: existingOrderId ? [{ id: existingOrderId }] : [] };
      }
      if (sql.includes('INSERT INTO commerce_orders')) {
        existingOrderId = String(params?.[0] || '');
      }
      if (sql.includes('commerce_payos_order_code_seq')) {
        return { rows: [{ v: 9876543 }] };
      }
      return { rows: [] };
    },
    release() {},
  };

  const mockPool = {
    async connect() {
      return mockClient;
    },
  } as any;

  const mockPayOs = {
    isConfigured: () => true,
    createPaymentLink: async () => ({
      paymentLinkId: 'plink_auc_01',
      checkoutUrl: 'https://pay.payos.vn/web/plink_auc_01',
      qrCode: '000201010212',
      bin: '970422',
      accountNumber: '123456789',
      accountName: 'NEXUS',
      description: 'Dau gia ORD-AUC',
    }),
  } as any;

  const mockCatalog = {
    findProduct: async () => null,
  } as any;

  const consumer = new AuctionWonConsumer(mockPool, mockPayOs, mockCatalog, undefined);

  const first = await consumer.handleAuctionWonEvent({
    auctionId: 'auc_01',
    winnerId: 'buyer_01',
    sellerId: 'seller_01',
    productId: 'prod_01',
    finalPrice: 4_500_000,
    productTitle: 'iPhone 15 Pro',
    paymentDeadline: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
  });

  assert.strictEqual(first.created, true);
  assert.ok(first.orderId);
  assert.ok(queries.some((q) => q.sql.includes('INSERT INTO commerce_orders')));
  assert.ok(queries.some((q) => q.sql.includes('INSERT INTO commerce_order_items')));
  assert.ok(queries.some((q) => q.sql.includes('INSERT INTO commerce_payments')));

  // Gửi lại event trùng lặp -> phải idempotent, không tạo thêm đơn thứ 2
  const second = await consumer.handleAuctionWonEvent({
    auctionId: 'auc_01',
    winnerId: 'buyer_01',
    sellerId: 'seller_01',
    productId: 'prod_01',
    finalPrice: 4_500_000,
  });

  assert.strictEqual(second.created, false);
  assert.strictEqual(second.orderId, first.orderId);
});

test('TASK-COM-01 (P2): processBrokerMessage retry tối đa 3 lần rồi mới đẩy DLQ', async () => {
  const failingPool = {
    async connect() {
      throw new Error('DB temporary unavailable');
    },
  } as any;

  const consumer = new AuctionWonConsumer(
    failingPool,
    { isConfigured: () => false } as any,
    { findProduct: async () => null } as any,
    undefined,
  );

  let acked = 0;
  let nacked = 0;
  const requeued: any[] = [];
  const channel = {
    ack: () => {
      acked += 1;
    },
    nack: () => {
      nacked += 1;
    },
    sendToQueue: (_q: string, _buf: Buffer, opts: any) => {
      requeued.push(opts);
    },
  };

  const content = Buffer.from(
    JSON.stringify({
      auctionId: 'auc_retry_01',
      winnerId: 'buyer_01',
      sellerId: 'seller_01',
      productId: 'prod_01',
      finalPrice: 1_000_000,
    }),
  );

  // Lần đầu (retryCount = 0) -> RETRY với x-retry-count = 1
  const r1 = await consumer.processBrokerMessage({ content, properties: { headers: {} } }, channel);
  assert.strictEqual(r1, 'RETRY');
  assert.strictEqual(acked, 1);
  assert.strictEqual(requeued[0].headers['x-retry-count'], 1);

  // Khi đã đạt MAX_AUCTION_WON_RETRIES -> đẩy sang DLQ (nack requeue=false)
  const rFinal = await consumer.processBrokerMessage(
    { content, properties: { headers: { 'x-retry-count': MAX_AUCTION_WON_RETRIES } } },
    channel,
  );
  assert.strictEqual(rFinal, 'DLQ');
  assert.strictEqual(nacked, 1);
});
