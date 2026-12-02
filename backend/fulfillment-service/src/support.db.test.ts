import test from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClientWrapper } from './infrastructure/database/PrismaClient';
import { PostgresSupportCaseRepository } from './infrastructure/repositories/PostgresSupportCaseRepository';
import { PostgresShipmentRepository } from './infrastructure/repositories/PostgresShipmentRepository';
import { PostgresInventoryRepository } from './infrastructure/repositories/PostgresInventoryRepository';
import { CarrierCode, ShipmentStatus } from './domain/entities/Shipment';

test('Fulfillment Persistence Integration Test Suite', async (t) => {
  const prisma = PrismaClientWrapper.getInstance();

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    t.skip('Bỏ qua integration test do Fulfillment PostgreSQL chưa khởi chạy');
    return;
  }

  const supportRepo = new PostgresSupportCaseRepository(prisma);
  const shipmentRepo = new PostgresShipmentRepository(prisma);

  t.after(async () => {
    await prisma.$disconnect();
  });

  await t.test('1. PostgresSupportCaseRepository: nạp dữ liệu mẫu và tìm kiếm', async () => {
    await supportRepo.seedIfEmpty();

    const pageRes = await supportRepo.search({ page: 1, limit: 10 });
    assert.ok(pageRes.total >= 3, `Expected at least 3 support cases, got ${pageRes.total}`);

    const caseItem = await supportRepo.findById('01a2314b-c2cd-741c-8995-8a44deb2bc2e');
    assert.ok(caseItem !== null, 'Case should exist');
    assert.equal(caseItem.customer, 'Minh Anh');
    assert.equal(caseItem.priority, 'Cao');
    assert.equal(caseItem.orderCode, 'NX-ORD-8021');
  });

  await t.test('2. PostgresSupportCaseRepository: xử lý giải quyết ticket (resolve)', async () => {
    const caseItem = await supportRepo.findById('01a2314b-c2cd-741c-8995-8a44deb2bc2e');
    assert.ok(caseItem !== null);

    caseItem.resolve(
      'APPROVED',
      'Đã duyệt yêu cầu hoàn tiền cho khách qua PayOS',
      'usr_support_001',
    );
    await supportRepo.save(caseItem);

    const reloaded = await supportRepo.findById('01a2314b-c2cd-741c-8995-8a44deb2bc2e');
    assert.ok(reloaded !== null);
    assert.equal(reloaded.status, 'RESOLVED');
    assert.equal(reloaded.resolutionNote, 'Đã duyệt yêu cầu hoàn tiền cho khách qua PayOS');
    assert.equal(reloaded.resolvedBy, 'usr_support_001');
  });

  await t.test('3. PostgresShipmentRepository: nạp dữ liệu mẫu và tra cứu vận đơn', async () => {
    await shipmentRepo.seedIfEmpty();

    const s = await shipmentRepo.findById('01a2314b-ab5b-7449-9059-5dc796a55f3e');
    assert.ok(s !== null, 'Shipment should exist');
    assert.ok(s.trackingCode.startsWith('GHN88'), 'Tracking code should start with GHN88');
    assert.equal(s.orderId, '01a230fb-590f-7966-b955-3c9c40b41646');
    assert.equal(s.carrier, CarrierCode.GHN);
    assert.equal(s.recipientName, 'Minh Anh');
  });

  await t.test(
    '4. PostgresShipmentRepository: cập nhật trạng thái vận chuyển và vị trí',
    async () => {
      const s = await shipmentRepo.findById('01a2314b-ab5b-7449-9059-5dc796a55f3e');
      assert.ok(s !== null);

      s.updateStatus(ShipmentStatus.IN_TRANSIT, 'Bưu cục Quận 1 · Đang giao đến người nhận');
      await shipmentRepo.update(s);

      const reloaded = await shipmentRepo.findById('01a2314b-ab5b-7449-9059-5dc796a55f3e');
      assert.ok(reloaded !== null);
      assert.equal(reloaded.status, ShipmentStatus.IN_TRANSIT);
      assert.equal(reloaded.currentLocation, 'Bưu cục Quận 1 · Đang giao đến người nhận');
    },
  );

  await t.test(
    '5. PostgresShipmentRepository: tính toán thống kê getDashboardSummary',
    async () => {
      const summary = await shipmentRepo.getDashboardSummary();
      assert.ok(typeof summary.flaggedShipments === 'number');
      assert.ok(summary.flaggedShipments >= 0);
      assert.ok(summary.recentCases.length > 0);
      assert.ok(summary.metrics.highPriorityCount >= 1);
    },
  );

  await t.test(
    '6. PostgresSupportCaseRepository: findByOrderId và lưu trữ buyer/seller evidence & verdict',
    async () => {
      const found = await supportRepo.findByOrderId('NX-ORD-8021');
      assert.ok(found !== null, 'Should find case by orderId NX-ORD-8021');
      assert.ok(found.orderCode === 'NX-ORD-8021' || found.orderId === 'NX-ORD-8021');

      // Test saving custom evidence and verdict
      found.submitBuyerEvidence({
        photos: ['https://storage.nexus.vn/evidence/test_broken.jpg'],
        videos: [],
        note: 'Hộp rách góc và móp sản phẩm bên trong',
      });
      found.submitSellerEvidence({
        photos: ['https://storage.nexus.vn/evidence/seller_pack.jpg'],
        videos: ['https://storage.nexus.vn/evidence/pack.mp4'],
        note: 'Video đóng gói chuẩn niêm phong',
      });
      found.issueVerdict(
        {
          decision: 'REFUND_BUYER',
          refundAmount: 320000,
          liableParty: 'SELLER',
          note: 'Chấp thuận hoàn tiền do hàng móp vỡ trong quá trình giao',
        },
        'usr_arbitrator_test',
      );

      await supportRepo.save(found);

      const reloaded = await supportRepo.findByOrderId('NX-ORD-8021');
      assert.ok(reloaded !== null);
      assert.equal(reloaded.status, 'RESOLVED');
      assert.ok(reloaded.buyerEvidence);
      assert.equal(
        reloaded.buyerEvidence.photos?.[0],
        'https://storage.nexus.vn/evidence/test_broken.jpg',
      );
      assert.ok(reloaded.sellerEvidence);
      assert.equal(
        reloaded.sellerEvidence.photos?.[0],
        'https://storage.nexus.vn/evidence/seller_pack.jpg',
      );
      assert.ok(reloaded.verdict);
      assert.equal(reloaded.verdict.decision, 'REFUND_BUYER');
      assert.equal(reloaded.verdict.refundAmount, 320000);
    },
  );

  await t.test(
    '7. PostgresInventoryRepository: Tra cứu tồn kho SKU và lưu sổ biến động trên PostgreSQL',
    async () => {
      const invRepo = new PostgresInventoryRepository(prisma);
      await invRepo.seedIfEmpty();

      const searchRes = await invRepo.search({ page: 1, limit: 10 });
      assert.ok(searchRes.total >= 6, `Expected at least 6 SKUs in DB, got ${searchRes.total}`);

      const item = await invRepo.findBySkuAndWarehouse('SKU-IP15PM-256');
      assert.ok(item !== null, 'SKU-IP15PM-256 should exist in PostgreSQL');
      assert.equal(item.reserved, 4);

      // Điều chỉnh tồn kho: STOCK_IN thêm 5 chiếc
      const initialOnHand = item.onHand;
      const initialAvailable = item.available;
      const ledger = item.adjust('STOCK_IN', 5, 'Nhập bổ sung lô hàng kiểm kê ngày 23/11');
      ledger.operatorId = 'admin_001';
      await invRepo.save(item, ledger);

      // Kiểm tra đọc lại trực tiếp từ PostgreSQL
      const updated = await invRepo.findBySkuAndWarehouse('SKU-IP15PM-256');
      assert.ok(updated !== null);
      assert.equal(updated.onHand, initialOnHand + 5);
      assert.equal(updated.available, initialAvailable + 5);

      // Kiểm tra đọc sổ biến động thực tế từ PostgreSQL
      const ledgers = await invRepo.getLedger('SKU-IP15PM-256');
      assert.ok(ledgers.length >= 2, 'Should have at least initial + adjustment ledgers');
      assert.equal(ledgers[0].quantityChange, 5);
      assert.equal(ledgers[0].reason, 'Nhập bổ sung lô hàng kiểm kê ngày 23/11');
    },
  );

  await t.test(
    '8. Prisma ORM: Truy vấn thực tế danh sách kho bãi (fulfillment_warehouses) và đối tác vận chuyển (fulfillment_carriers) từ PostgreSQL',
    async () => {
      // 1. Kiểm tra bảng fulfillment_warehouses
      const warehouses = await prisma.warehouse.findMany({
        where: { isActive: true },
        orderBy: { id: 'asc' },
      });
      assert.ok(
        warehouses.length >= 2,
        `Expected at least 2 warehouses in DB, got ${warehouses.length}`,
      );
      const hcmWarehouse = warehouses.find((w) => w.code === 'WH_001');
      assert.ok(hcmWarehouse !== undefined, 'Warehouse WH_001 must exist');
      assert.equal(hcmWarehouse?.city, 'Hồ Chí Minh');

      // 2. Kiểm tra bảng fulfillment_carriers
      const carriers = await prisma.carrier.findMany({
        where: { isActive: true },
        orderBy: { id: 'asc' },
      });
      assert.ok(
        carriers.length >= 4,
        `Expected at least 4 active carriers in DB, got ${carriers.length}`,
      );
      const carrierCodes = carriers.map((c) => c.carrierCode);
      assert.ok(carrierCodes.includes('GHN'), 'GHN must exist in fulfillment_carriers');
      assert.ok(carrierCodes.includes('GHTK'), 'GHTK must exist in fulfillment_carriers');
      assert.ok(
        carrierCodes.includes('VIETTEL_POST'),
        'VIETTEL_POST must exist in fulfillment_carriers',
      );
      assert.ok(
        carrierCodes.includes('JT_EXPRESS'),
        'JT_EXPRESS must exist in fulfillment_carriers',
      );
    },
  );

  await t.test(
    '9. Prisma ORM: PostgresSupportCaseRepository.getSlaAnalytics tổng hợp thời gian xử lý SLA từ PostgreSQL',
    async () => {
      const now = new Date();
      const fromStr = new Date(now.getTime() + 7 * 3600000 - 30 * 86400000)
        .toISOString()
        .slice(0, 10);
      const toStr = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
      const sla = await supportRepo.getSlaAnalytics({
        from: new Date(`${fromStr}T00:00:00.000+07:00`),
        to: new Date(`${toStr}T23:59:59.999+07:00`),
        fromStr,
        toStr,
        granularity: 'day',
      });
      assert.equal(sla.from, fromStr);
      assert.equal(sla.to, toStr);
      assert.ok(sla.rows.length >= 30, 'Phải trả chuỗi ngày liên tục');
      assert.equal(typeof sla.summary.avgHandlingMinutes, 'number');
      assert.equal(typeof sla.summary.slaComplianceRate, 'number');
    },
  );
});
