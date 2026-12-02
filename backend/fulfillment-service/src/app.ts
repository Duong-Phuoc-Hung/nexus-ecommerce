import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import { IShipmentRepository } from './domain/repositories/IShipmentRepository';
import { ISupportCaseRepository } from './domain/repositories/ISupportCaseRepository';
import { IInventoryRepository } from './domain/repositories/IInventoryRepository';
import { IWarehouseTransferRepository } from './domain/repositories/IWarehouseTransferRepository';
import { InMemoryShipmentRepository } from './infrastructure/repositories/InMemoryShipmentRepository';
import { InMemoryInventoryRepository } from './infrastructure/repositories/InMemoryInventoryRepository';
import { InMemorySupportCaseRepository } from './infrastructure/repositories/InMemorySupportCaseRepository';
import { InMemoryWarehouseTransferRepository } from './infrastructure/repositories/InMemoryWarehouseTransferRepository';
import { PostgresShipmentRepository } from './infrastructure/repositories/PostgresShipmentRepository';
import { PostgresSupportCaseRepository } from './infrastructure/repositories/PostgresSupportCaseRepository';
import { PostgresInventoryRepository } from './infrastructure/repositories/PostgresInventoryRepository';
import { PostgresWarehouseTransferRepository } from './infrastructure/repositories/PostgresWarehouseTransferRepository';
import { PrismaClientWrapper } from './infrastructure/database/PrismaClient';

import { GetShipmentDetailUseCase } from './application/use-cases/GetShipmentDetailUseCase';
import { SearchShipmentsUseCase } from './application/use-cases/SearchShipmentsUseCase';
import { UpdateShipmentStatusUseCase } from './application/use-cases/UpdateShipmentStatusUseCase';
import { ManualOverrideShipmentUseCase } from './application/use-cases/ManualOverrideShipmentUseCase';
import { GetFulfillmentSummaryUseCase } from './application/use-cases/GetFulfillmentSummaryUseCase';
import { ProcessCarrierWebhookUseCase } from './application/use-cases/ProcessCarrierWebhookUseCase';
import { CreateShipmentUseCase } from './application/use-cases/CreateShipmentUseCase';
import { RequestRedeliveryUseCase } from './application/use-cases/RequestRedeliveryUseCase';
import { ConfirmReturnUseCase } from './application/use-cases/ConfirmReturnUseCase';

import { GetSkuInventoryUseCase } from './application/use-cases/GetSkuInventoryUseCase';
import { AdjustInventoryUseCase } from './application/use-cases/AdjustInventoryUseCase';
import { CreateWarehouseUseCase } from './application/use-cases/CreateWarehouseUseCase';
import { CreateWarehouseTransferUseCase } from './application/use-cases/CreateWarehouseTransferUseCase';
import { DispatchWarehouseTransferUseCase } from './application/use-cases/DispatchWarehouseTransferUseCase';
import { ReceiveWarehouseTransferUseCase } from './application/use-cases/ReceiveWarehouseTransferUseCase';
import { CancelWarehouseTransferUseCase } from './application/use-cases/CancelWarehouseTransferUseCase';
import { ListWarehouseTransfersUseCase } from './application/use-cases/ListWarehouseTransfersUseCase';
import { GetWarehouseTransferDetailUseCase } from './application/use-cases/GetWarehouseTransferDetailUseCase';

import { ListSupportCasesUseCase } from './application/use-cases/ListSupportCasesUseCase';
import { ResolveSupportCaseUseCase } from './application/use-cases/ResolveSupportCaseUseCase';
import { GetDisputesUseCase } from './application/use-cases/GetDisputesUseCase';
import { IssueDisputeVerdictUseCase } from './application/use-cases/IssueDisputeVerdictUseCase';
import { SubmitSellerEvidenceUseCase } from './application/use-cases/SubmitSellerEvidenceUseCase';
import { CommerceOrderClient } from './infrastructure/clients/CommerceOrderClient';

import { ShipmentController } from './interfaces/http/controllers/ShipmentController';
import { InventoryController } from './interfaces/http/controllers/InventoryController';
import { SupportCaseController } from './interfaces/http/controllers/SupportCaseController';
import { WarehouseTransferController } from './interfaces/http/controllers/WarehouseTransferController';

import { createShipmentRoutes } from './interfaces/http/routes/ShipmentRoutes';
import { createInventoryRoutes } from './interfaces/http/routes/InventoryRoutes';
import { createSupportCaseRoutes } from './interfaces/http/routes/SupportCaseRoutes';
import { createWarehouseTransferRoutes } from './interfaces/http/routes/WarehouseTransferRoutes';

export function createApplication(): Application {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '15mb' }));

  app.get('/health', (_req: Request, res: Response) => {
    const autoSeed =
      process.env.ENABLE_AUTO_SEED === 'true' ||
      (process.env.NODE_ENV !== 'production' &&
        process.env.NODE_ENV !== 'test' &&
        process.env.ENABLE_AUTO_SEED !== 'false');

    res.status(200).json({
      status: 'UP',
      service: 'fulfillment-service',
      boundedContext: 'Shipping, Multi-Warehouse Inventory & Support (SRS 2.3, 2.6, 3.6)',
      persistence: process.env.USE_IN_MEMORY_DB === 'true' ? 'in-memory' : 'postgresql',
      autoSeed,
      port: process.env.PORT || process.env.FULFILLMENT_SERVICE_PORT || 4005,
      timestamp: new Date().toISOString(),
    });
  });

  // 1. Repositories (Hỗ trợ chuyển đổi linh hoạt PostgreSQL / In-Memory cho test & CI)
  let shipmentRepository: IShipmentRepository;
  let supportCaseRepository: ISupportCaseRepository;
  let inventoryRepository: IInventoryRepository;
  let warehouseTransferRepository: IWarehouseTransferRepository;

  if (process.env.USE_IN_MEMORY_DB === 'true') {
    shipmentRepository = new InMemoryShipmentRepository();
    supportCaseRepository = new InMemorySupportCaseRepository();
    inventoryRepository = new InMemoryInventoryRepository();
    warehouseTransferRepository = new InMemoryWarehouseTransferRepository();
  } else {
    const prisma = PrismaClientWrapper.getInstance();
    const pgShipmentRepo = new PostgresShipmentRepository(prisma);
    const pgSupportCaseRepo = new PostgresSupportCaseRepository(prisma);
    const pgInventoryRepo = new PostgresInventoryRepository(prisma);
    const pgTransferRepo = new PostgresWarehouseTransferRepository(prisma);

    // Kiểm soát nạp dữ liệu mẫu (Auto-Seeding)
    const shouldAutoSeed =
      process.env.ENABLE_AUTO_SEED === 'true' ||
      (process.env.NODE_ENV !== 'production' &&
        process.env.NODE_ENV !== 'test' &&
        process.env.ENABLE_AUTO_SEED !== 'false');

    if (shouldAutoSeed) {
      pgShipmentRepo.seedIfEmpty().catch((err: Error) => {
        console.warn('[FulfillmentService] Async shipment seed warning:', err.message);
      });
      pgSupportCaseRepo.seedIfEmpty().catch((err: Error) => {
        console.warn('[FulfillmentService] Async support case seed warning:', err.message);
      });
      pgInventoryRepo.seedIfEmpty().catch((err: Error) => {
        console.warn('[FulfillmentService] Async inventory seed warning:', err.message);
      });
    }

    shipmentRepository = pgShipmentRepo;
    supportCaseRepository = pgSupportCaseRepo;
    inventoryRepository = pgInventoryRepo;
    warehouseTransferRepository = pgTransferRepo;
  }

  // 2. Use Cases - Vận đơn (Shipments)
  const commerceOrderClient = new CommerceOrderClient();
  const getShipmentDetailUseCase = new GetShipmentDetailUseCase(shipmentRepository);
  const searchShipmentsUseCase = new SearchShipmentsUseCase(shipmentRepository);
  const updateShipmentStatusUseCase = new UpdateShipmentStatusUseCase(
    shipmentRepository,
    commerceOrderClient,
  );
  const manualOverrideShipmentUseCase = new ManualOverrideShipmentUseCase(
    shipmentRepository,
    commerceOrderClient,
  );
  const getFulfillmentSummaryUseCase = new GetFulfillmentSummaryUseCase(shipmentRepository);
  const processCarrierWebhookUseCase = new ProcessCarrierWebhookUseCase(
    shipmentRepository,
    commerceOrderClient,
  );
  const createShipmentUseCase = new CreateShipmentUseCase(shipmentRepository);
  const requestRedeliveryUseCase = new RequestRedeliveryUseCase(shipmentRepository);
  const confirmReturnUseCase = new ConfirmReturnUseCase(
    shipmentRepository,
    commerceOrderClient,
    inventoryRepository,
  );

  // 3. Use Cases - Tồn kho đa kho & Điều chuyển (Multi-Warehouse Inventory & Transfers)
  const getSkuInventoryUseCase = new GetSkuInventoryUseCase(inventoryRepository);
  const adjustInventoryUseCase = new AdjustInventoryUseCase(inventoryRepository);
  const createWarehouseUseCase = new CreateWarehouseUseCase(inventoryRepository);
  const createWarehouseTransferUseCase = new CreateWarehouseTransferUseCase(
    warehouseTransferRepository,
    inventoryRepository,
  );
  const dispatchWarehouseTransferUseCase = new DispatchWarehouseTransferUseCase(
    warehouseTransferRepository,
    inventoryRepository,
  );
  const receiveWarehouseTransferUseCase = new ReceiveWarehouseTransferUseCase(
    warehouseTransferRepository,
    inventoryRepository,
  );
  const cancelWarehouseTransferUseCase = new CancelWarehouseTransferUseCase(
    warehouseTransferRepository,
    inventoryRepository,
  );
  const listWarehouseTransfersUseCase = new ListWarehouseTransfersUseCase(
    warehouseTransferRepository,
  );
  const getWarehouseTransferDetailUseCase = new GetWarehouseTransferDetailUseCase(
    warehouseTransferRepository,
  );

  // 4. Use Cases - Hồ sơ khiếu nại (Support Cases)
  const listSupportCasesUseCase = new ListSupportCasesUseCase(supportCaseRepository);
  const resolveSupportCaseUseCase = new ResolveSupportCaseUseCase(supportCaseRepository);
  const getDisputesUseCase = new GetDisputesUseCase(supportCaseRepository);
  const issueDisputeVerdictUseCase = new IssueDisputeVerdictUseCase(supportCaseRepository);
  const submitSellerEvidenceUseCase = new SubmitSellerEvidenceUseCase(supportCaseRepository);

  // 5. Controllers
  const shipmentController = new ShipmentController(
    getShipmentDetailUseCase,
    searchShipmentsUseCase,
    updateShipmentStatusUseCase,
    manualOverrideShipmentUseCase,
    getFulfillmentSummaryUseCase,
    processCarrierWebhookUseCase,
    createShipmentUseCase,
    requestRedeliveryUseCase,
    confirmReturnUseCase,
    commerceOrderClient,
  );
  const inventoryController = new InventoryController(
    getSkuInventoryUseCase,
    adjustInventoryUseCase,
    inventoryRepository,
    createWarehouseUseCase,
  );
  const supportCaseController = new SupportCaseController(
    listSupportCasesUseCase,
    resolveSupportCaseUseCase,
    getDisputesUseCase,
    issueDisputeVerdictUseCase,
    submitSellerEvidenceUseCase,
    supportCaseRepository,
  );
  const warehouseTransferController = new WarehouseTransferController(
    createWarehouseTransferUseCase,
    dispatchWarehouseTransferUseCase,
    receiveWarehouseTransferUseCase,
    cancelWarehouseTransferUseCase,
    listWarehouseTransfersUseCase,
    getWarehouseTransferDetailUseCase,
  );

  // 6. Routes
  const shipmentRoutes = createShipmentRoutes(shipmentController);
  const inventoryRoutes = createInventoryRoutes(inventoryController);
  const supportCaseRoutes = createSupportCaseRoutes(supportCaseController);
  const warehouseTransferRoutes = createWarehouseTransferRoutes(warehouseTransferController);

  // Mount routes
  app.use('/api/v1/fulfillments/inventory', inventoryRoutes);
  app.use('/api/v1/fulfillment/inventory', inventoryRoutes);
  app.use('/api/v1/fulfillments/transfers', warehouseTransferRoutes);
  app.use('/api/v1/fulfillment/transfers', warehouseTransferRoutes);
  app.use('/api/v1/fulfillments', shipmentRoutes);
  app.use('/api/v1/fulfillment', shipmentRoutes);

  // Support Portal routes (Cases + Dashboard)
  app.use('/api/v1/support', supportCaseRoutes);
  app.use('/api/v1/support', shipmentRoutes);

  return app;
}
