import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrdersApi, isAuctionOrder } from './orders.api';
import type { RequestApi } from '../../../lib/axios/http';

test('RG-26: isAuctionOrder recognizes NX-ORD-AUC- and ORD-AUC- prefixes even without metadata', () => {
  assert.equal(isAuctionOrder({ orderCode: 'NX-ORD-AUC-12345678' }), true);
  assert.equal(isAuctionOrder({ id: 'NX-ORD-AUC-87654321' }), true);
  assert.equal(isAuctionOrder({ orderCode: 'ORD-AUC-99999999' }), true);
  assert.equal(isAuctionOrder({ orderCode: 'NX-ORD-12345678' }), false);
  assert.equal(isAuctionOrder({ orderCode: 'NX-ORD-12345678', orderSource: 'AUCTION' }), true);
  assert.equal(isAuctionOrder({ orderCode: 'NX-ORD-12345678', auctionId: 'auc-1' }), true);
});

test('RG-27: executeRefund accepts HTTP 202 envelope with pending=true, success=false, data.status=PENDING', async () => {
  const api = createOrdersApi((async () => ({
    success: false,
    pending: true,
    message: 'Refund is pending gateway reconciliation',
    data: {
      orderId: 'order-202',
      refundTransactionId: 'rf-202',
      amount: 150000,
      status: 'PENDING',
      completedAt: '',
      message: 'Đang chờ đối soát hoàn tiền',
      needsReconciliation: true,
    },
  })) as unknown as RequestApi);

  const result = await api.executeRefund('order-202', { refundAmount: 150000 });
  assert.equal(result.orderId, 'order-202');
  assert.equal(result.status, 'PENDING');
  assert.equal(result.needsReconciliation, true);
});
