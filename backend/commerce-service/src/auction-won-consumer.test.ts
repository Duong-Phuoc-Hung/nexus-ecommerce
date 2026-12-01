import test from 'node:test';
import assert from 'node:assert/strict';
import { AuctionWonConsumer } from './infrastructure/messaging/AuctionWonConsumer';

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
