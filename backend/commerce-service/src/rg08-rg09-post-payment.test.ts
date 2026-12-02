import test from 'node:test';
import assert from 'node:assert/strict';
import { CheckoutService } from './application/checkout/CheckoutService';
import type {
  ICatalogClient,
  ICheckoutRepository,
  INotificationClient,
  IPaymentGateway,
  IShippingQuote,
} from './application/checkout/ports';

function createBaseDeps(overrides?: {
  catalog?: Partial<ICatalogClient>;
  notificationClient?: INotificationClient;
  applyOutcomes?: Array<'PAID' | 'DUPLICATE'>;
}) {
  const outcomes = [...(overrides?.applyOutcomes ?? ['PAID', 'DUPLICATE'])];
  const order = {
    id: 'order-rg08-09',
    orderCode: 'NX-ORD-12345678',
    buyerId: 'buyer-1',
    status: 'PAID',
    paymentMethod: 'PAYOS',
    totalAmount: 250000,
    shippingFee: 0,
    items: [
      { productId: 'prod-ok', quantity: 1 },
      { productId: 'prod-flaky', quantity: 2 },
    ],
    shippingAddress: {
      fullName: 'Buyer',
      phone: '0900000000',
      province: 'HCM',
      addressLine: '123 Test',
      country: 'VN',
    },
    expiresAt: new Date(Date.now() + 60_000),
    createdAt: new Date(),
  };

  const repo = {
    applyPaymentResult: async () => outcomes.shift() ?? 'DUPLICATE',
    findOrderByPayosCode: async () => order,
    findOrder: async () => order,
  } as unknown as ICheckoutRepository;

  const gateway = {
    isConfigured: () => true,
    verifyWebhook: () => ({
      orderCode: 123456,
      amount: 250000,
      success: true,
      raw: {},
    }),
  } as unknown as IPaymentGateway;

  const shipping = {} as IShippingQuote;
  const catalog = {
    findProduct: async () => null,
    deductStock: async () => true,
    ...overrides?.catalog,
  } as ICatalogClient;

  return {
    repo,
    catalog,
    shipping,
    gateway,
    notificationClient: overrides?.notificationClient,
  };
}

test('RG-08: DUPLICATE webhook retries failed deductStock without double-deducting succeeded items', async () => {
  let flakyFailures = 1;
  const callsByProduct = new Map<string, number>();

  const deps = createBaseDeps({
    catalog: {
      deductStock: async (productId: string) => {
        callsByProduct.set(productId, (callsByProduct.get(productId) ?? 0) + 1);
        if (productId === 'prod-flaky' && flakyFailures > 0) {
          flakyFailures -= 1;
          throw new Error('Catalog temporarily unavailable');
        }
        return true;
      },
    },
  });

  const service = new CheckoutService(
    deps.repo,
    deps.catalog,
    deps.shipping,
    deps.gateway,
    undefined,
    deps.notificationClient,
  );

  const firstOutcome = await service.handleWebhook({ mock: 1 });
  assert.equal(firstOutcome, 'PAID');
  assert.equal(callsByProduct.get('prod-ok'), 1);
  assert.equal(callsByProduct.get('prod-flaky'), 1);

  const secondOutcome = await service.handleWebhook({ mock: 2 });
  assert.equal(secondOutcome, 'DUPLICATE');
  assert.equal(callsByProduct.get('prod-ok'), 1, 'Succeeded item must not be deducted twice');
  assert.equal(callsByProduct.get('prod-flaky'), 2, 'Failed item must be retried on replay');

  const thirdOutcome = await service.handleWebhook({ mock: 3 });
  assert.equal(thirdOutcome, 'DUPLICATE');
  assert.equal(callsByProduct.get('prod-flaky'), 2, 'Once all items succeed, no further retries');
});

test('RG-09: two CheckoutService instances emit identical deterministic idempotencyKey for order notification', async () => {
  const seenKeys = new Set<string>();
  let persistedCount = 0;

  const sharedNotificationStore: INotificationClient = {
    sendInAppNotification: async (params) => {
      assert.ok(params.idempotencyKey, 'idempotencyKey must be provided');
      if (!seenKeys.has(params.idempotencyKey)) {
        seenKeys.add(params.idempotencyKey);
        persistedCount += 1;
      }
      return true;
    },
  };

  const deps1 = createBaseDeps({
    applyOutcomes: ['PAID'],
    notificationClient: sharedNotificationStore,
  });
  const deps2 = createBaseDeps({
    applyOutcomes: ['DUPLICATE'],
    notificationClient: sharedNotificationStore,
  });

  const instance1 = new CheckoutService(
    deps1.repo,
    deps1.catalog,
    deps1.shipping,
    deps1.gateway,
    undefined,
    deps1.notificationClient,
  );
  const instance2 = new CheckoutService(
    deps2.repo,
    deps2.catalog,
    deps2.shipping,
    deps2.gateway,
    undefined,
    deps2.notificationClient,
  );

  await instance1.handleWebhook({ mock: 1 });
  await instance2.handleWebhook({ mock: 2 });

  assert.equal(persistedCount, 1);
  assert.deepEqual([...seenKeys], ['payos-paid:order-rg08-09:in-app']);
});
