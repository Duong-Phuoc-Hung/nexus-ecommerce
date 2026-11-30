import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import { createApplication } from './app';

function createTestToken(payload: { sub: string; email: string; role: string }): string {
  const secret =
    process.env.JWT_ACCESS_SECRET || 'nexus_super_secret_jwt_access_key_min_32_chars_local_dev';
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + 3600,
    }),
  ).toString('base64url');

  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${fullPayload}`)
    .digest('base64url');

  return `${header}.${fullPayload}.${signature}`;
}

async function withFulfillmentServer<T>(run: (baseUrl: string) => Promise<T>): Promise<T> {
  process.env.NODE_ENV = 'test';
  process.env.USE_IN_MEMORY_DB = 'true';
  process.env.JWT_ACCESS_SECRET = 'nexus_super_secret_jwt_access_key_min_32_chars_local_dev';

  const server = createApplication().listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  try {
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

test('SRS 3.6.1: Multi-Warehouse Management - List & Create Physical Warehouses', async () => {
  await withFulfillmentServer(async (baseUrl) => {
    const adminToken = createTestToken({
      sub: 'usr_admin',
      email: 'admin@nexus.vn',
      role: 'ADMIN',
    });

    // 1. Lấy danh sách các kho vật lý ban đầu (WH_001, WH_002, WH_003)
    const listRes = await fetch(`${baseUrl}/api/v1/fulfillments/inventory/warehouses`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as any;
    assert.equal(listJson.success, true);
    assert.ok(Array.isArray(listJson.data));
    assert.ok(listJson.data.length >= 3);

    const codes = listJson.data.map((w: any) => w.code);
    assert.ok(codes.includes('WH_001'));
    assert.ok(codes.includes('WH_002'));
    assert.ok(codes.includes('WH_003'));

    // 2. Tạo thêm kho vật lý mới (WH_004)
    const createRes = await fetch(`${baseUrl}/api/v1/fulfillments/inventory/warehouses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        code: 'WH_004',
        name: 'Kho Phân Phối Cần Thơ - Tây Nam Bộ',
        address: 'KCN Trà Nóc, Quận Bình Thủy',
        city: 'Cần Thơ',
      }),
    });
    assert.equal(createRes.status, 201);
    const createJson = (await createRes.json()) as any;
    assert.equal(createJson.success, true);
    assert.equal(createJson.data.code, 'WH_004');
    assert.equal(createJson.data.city, 'Cần Thơ');

    // 3. Từ chối tạo trùng mã kho
    const duplicateRes = await fetch(`${baseUrl}/api/v1/fulfillments/inventory/warehouses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        code: 'WH_004',
        name: 'Kho Trùng Mã',
        address: 'Hà Nội',
        city: 'Hà Nội',
      }),
    });
    assert.equal(duplicateRes.status, 400);
  });
});

test('SRS 3.6.1: Quality Segregation - Quarantine, Release Quarantine & Damaged Stock', async () => {
  await withFulfillmentServer(async (baseUrl) => {
    const adminToken = createTestToken({
      sub: 'usr_admin',
      email: 'admin@nexus.vn',
      role: 'ADMIN',
    });

    const sku = 'NX-RETRO-35-CAM';
    const warehouseId = 'WH_001';

    // 1. Kiểm tra số lượng tồn ban đầu: onHand = 40, reserved = 5, available = 35
    const getRes = await fetch(
      `${baseUrl}/api/v1/fulfillments/inventory?sku=${sku}&warehouseId=${warehouseId}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(getRes.status, 200);
    const getJson = (await getRes.json()) as any;
    assert.equal(getJson.data[0].onHand, 40);
    assert.equal(getJson.data[0].available, 35);
    assert.equal(getJson.data[0].quarantineQuantity, 0);

    // 2. Chuyển 10 chiếc vào diện Cách ly (QUARANTINE) để kiểm định chất lượng
    const quarantineRes = await fetch(`${baseUrl}/api/v1/fulfillments/inventory/adjust`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sku,
        warehouseId,
        adjustmentType: 'QUARANTINE',
        quantity: 10,
        reason: 'Nghi ngờ móp bao bì trong quá trình dỡ hàng',
      }),
    });
    assert.equal(quarantineRes.status, 200);
    const quarantineJson = (await quarantineRes.json()) as any;
    assert.equal(quarantineJson.data.onHand, 30); // 40 - 10 = 30
    assert.equal(quarantineJson.data.available, 25); // 30 - 5 reserved = 25
    assert.equal(quarantineJson.data.quarantineQuantity, 10);
    assert.equal(quarantineJson.data.unavailableQuantity, 11); // 10 quarantine + 1 damaged ban đầu = 11

    // 3. Chặn cách ly vượt quá số lượng khả dụng (ALLOW_OVERSELL: false)
    const overQuarantineRes = await fetch(`${baseUrl}/api/v1/fulfillments/inventory/adjust`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sku,
        warehouseId,
        adjustmentType: 'QUARANTINE',
        quantity: 50,
        reason: 'Cách ly vượt mức tồn',
      }),
    });
    assert.equal(overQuarantineRes.status, 400);

    // 4. Giải phóng 6 chiếc từ Cách ly về khả dụng sau khi kiểm định đạt chuẩn (RELEASE_QUARANTINE)
    const releaseRes = await fetch(`${baseUrl}/api/v1/fulfillments/inventory/adjust`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sku,
        warehouseId,
        adjustmentType: 'RELEASE_QUARANTINE',
        quantity: 6,
        reason: 'Kiểm định chất lượng đạt chuẩn, bao bì nguyên vẹn',
      }),
    });
    assert.equal(releaseRes.status, 200);
    const releaseJson = (await releaseRes.json()) as any;
    assert.equal(releaseJson.data.onHand, 36); // 30 + 6 = 36
    assert.equal(releaseJson.data.available, 31); // 36 - 5 reserved = 31
    assert.equal(releaseJson.data.quarantineQuantity, 4); // 10 - 6 = 4

    // 5. Tiêu hủy / thanh lý hàng hỏng (DISPOSE_DAMAGED)
    const disposeRes = await fetch(`${baseUrl}/api/v1/fulfillments/inventory/adjust`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sku,
        warehouseId,
        adjustmentType: 'DISPOSE_DAMAGED',
        quantity: 1,
        reason: 'Biên bản tiêu hủy phụ kiện vỡ hỏng không thể phục hồi',
      }),
    });
    assert.equal(disposeRes.status, 200);
    const disposeJson = (await disposeRes.json()) as any;
    assert.equal(disposeJson.data.damagedQuantity, 0);
  });
});

test('SRS 3.6.1: Inter-Warehouse Transfer Lifecycle - Create -> Dispatch -> Receive', async () => {
  await withFulfillmentServer(async (baseUrl) => {
    const adminToken = createTestToken({
      sub: 'usr_admin',
      email: 'admin@nexus.vn',
      role: 'ADMIN',
    });

    const sku = 'NX-SPORT-WATCH-S2';
    const fromWarehouse = 'WH_001';
    const toWarehouse = 'WH_002';
    const transferQty = 15;

    // 1. Kiểm tra tồn kho tại kho xuất (WH_001): onHand = 120, reserved = 20, available = 100
    const fromInvBeforeRes = await fetch(
      `${baseUrl}/api/v1/fulfillments/inventory?sku=${sku}&warehouseId=${fromWarehouse}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    const fromInvBefore = (await fromInvBeforeRes.json()) as any;
    assert.equal(fromInvBefore.data[0].onHand, 120);
    assert.equal(fromInvBefore.data[0].available, 100);

    // 2. Lập phiếu điều chuyển mới (POST /api/v1/fulfillments/transfers)
    const createTransferRes = await fetch(`${baseUrl}/api/v1/fulfillments/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        fromWarehouseCode: fromWarehouse,
        toWarehouseCode: toWarehouse,
        items: [{ skuCode: sku, quantity: transferQty }],
        reason: 'Cân đối nhu cầu đồng hồ thể thao cho thị trường Hà Nội',
        notes: 'Chuyển đường bộ, xe tải BKS 29C-12345',
      }),
    });
    assert.equal(createTransferRes.status, 201);
    const transfer = (await createTransferRes.json()) as any;
    assert.equal(transfer.success, true);
    assert.equal(transfer.data.status, 'PENDING');
    assert.equal(transfer.data.fromWarehouseCode, 'WH_001');
    assert.equal(transfer.data.toWarehouseCode, 'WH_002');
    assert.equal(transfer.data.items[0].quantity, 15);

    const transferId = transfer.data.id;

    // 3. Xuất kho điều chuyển (POST /transfers/:id/dispatch): PENDING -> IN_TRANSIT
    const dispatchRes = await fetch(
      `${baseUrl}/api/v1/fulfillments/transfers/${transferId}/dispatch`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ notes: 'Đã bàn giao hàng cho tài xế bưu cục xuất' }),
      },
    );
    assert.equal(dispatchRes.status, 200);
    const dispatchJson = (await dispatchRes.json()) as any;
    assert.equal(dispatchJson.data.status, 'IN_TRANSIT');
    assert.ok(dispatchJson.data.dispatchedAt);

    // Xác minh kho xuất (WH_001) đã trừ 15 sản phẩm: onHand = 105, available = 85
    const fromInvAfterDispatchRes = await fetch(
      `${baseUrl}/api/v1/fulfillments/inventory?sku=${sku}&warehouseId=${fromWarehouse}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    const fromInvAfterDispatch = (await fromInvAfterDispatchRes.json()) as any;
    assert.equal(fromInvAfterDispatch.data[0].onHand, 105);
    assert.equal(fromInvAfterDispatch.data[0].available, 85);

    // 4. Nghiệm thu nhập kho đích (POST /transfers/:id/receive): IN_TRANSIT -> COMPLETED
    const receiveRes = await fetch(
      `${baseUrl}/api/v1/fulfillments/transfers/${transferId}/receive`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ notes: 'Kho Hà Nội đã kiểm đếm đủ 15 chiếc nguyên seal' }),
      },
    );
    assert.equal(receiveRes.status, 200);
    const receiveJson = (await receiveRes.json()) as any;
    assert.equal(receiveJson.data.status, 'COMPLETED');
    assert.ok(receiveJson.data.completedAt);

    // Xác minh kho đích (WH_002) đã nhận đủ 15 sản phẩm
    const toInvAfterReceiveRes = await fetch(
      `${baseUrl}/api/v1/fulfillments/inventory?sku=${sku}&warehouseId=${toWarehouse}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    const toInvAfterReceive = (await toInvAfterReceiveRes.json()) as any;
    assert.equal(toInvAfterReceive.data[0].onHand, 15);
    assert.equal(toInvAfterReceive.data[0].available, 15);

    // 5. Tra cứu danh sách phiếu điều chuyển (GET /transfers)
    const listTransfersRes = await fetch(
      `${baseUrl}/api/v1/fulfillments/transfers?status=COMPLETED`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(listTransfersRes.status, 200);
    const listTransfersJson = (await listTransfersRes.json()) as any;
    assert.ok(listTransfersJson.data.some((t: any) => t.id === transferId));
  });
});

test('SRS 3.6.1: Inter-Warehouse Transfer Cancellation & Automatic Refund Back to Source', async () => {
  await withFulfillmentServer(async (baseUrl) => {
    const adminToken = createTestToken({
      sub: 'usr_admin',
      email: 'admin@nexus.vn',
      role: 'ADMIN',
    });

    const sku = 'NX-IPHONE-15-BLUE';
    const fromWarehouse = 'WH_001';
    const toWarehouse = 'WH_003';
    const transferQty = 8;

    // 1. Tạo và xuất kho phiếu điều chuyển
    const createRes = await fetch(`${baseUrl}/api/v1/fulfillments/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        fromWarehouseCode: fromWarehouse,
        toWarehouseCode: toWarehouse,
        items: [{ skuCode: sku, quantity: transferQty }],
        reason: 'Thử nghiệm hủy điều chuyển',
      }),
    });
    const transfer = (await createRes.json()) as any;
    const transferId = transfer.data.id;

    // Dispatch sang IN_TRANSIT (đã trừ kho nguồn)
    await fetch(`${baseUrl}/api/v1/fulfillments/transfers/${transferId}/dispatch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
    });

    // 2. Hủy phiếu điều chuyển khi đang vận chuyển (POST /transfers/:id/cancel)
    const cancelRes = await fetch(`${baseUrl}/api/v1/fulfillments/transfers/${transferId}/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reason: 'Sự cố xe hỏng trên đường, quay đầu hoàn lại kho nguồn' }),
    });
    assert.equal(cancelRes.status, 200);
    const cancelJson = (await cancelRes.json()) as any;
    assert.equal(cancelJson.data.status, 'CANCELLED');

    // 3. Kiểm tra số lượng tồn kho nguồn được hoàn trả lại nguyên vẹn (150 onHand, 125 available)
    const fromInvRes = await fetch(
      `${baseUrl}/api/v1/fulfillments/inventory?sku=${sku}&warehouseId=${fromWarehouse}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    const fromInv = (await fromInvRes.json()) as any;
    assert.equal(fromInv.data[0].onHand, 150);
    assert.equal(fromInv.data[0].available, 125);
  });
});
