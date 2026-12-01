import { Router } from 'express';
import { WarehouseTransferController } from '../controllers/WarehouseTransferController';
import { requireAuth, requireInventoryPermission } from '../../../infrastructure/security/auth';

export function createWarehouseTransferRoutes(controller: WarehouseTransferController): Router {
  const router = Router();

  // 1. GET /api/v1/fulfillments/transfers - Danh sách phiếu điều chuyển
  router.get('/', requireAuth, requireInventoryPermission('VIEW'), (req, res) =>
    controller.listTransfers(req, res),
  );

  // 2. POST /api/v1/fulfillments/transfers - Tạo phiếu điều chuyển mới
  router.post('/', requireAuth, requireInventoryPermission('ADJUST'), (req, res) =>
    controller.createTransfer(req, res),
  );

  // 3. GET /api/v1/fulfillments/transfers/:id - Chi tiết phiếu điều chuyển
  router.get('/:id', requireAuth, requireInventoryPermission('VIEW'), (req, res) =>
    controller.getTransfer(req, res),
  );

  // 4. POST /api/v1/fulfillments/transfers/:id/dispatch - Bắt đầu điều chuyển (Xuất kho)
  router.post('/:id/dispatch', requireAuth, requireInventoryPermission('ADJUST'), (req, res) =>
    controller.dispatchTransfer(req, res),
  );

  // 5. POST /api/v1/fulfillments/transfers/:id/receive - Nghiệm thu nhập kho đích
  router.post('/:id/receive', requireAuth, requireInventoryPermission('ADJUST'), (req, res) =>
    controller.receiveTransfer(req, res),
  );

  // 6. POST /api/v1/fulfillments/transfers/:id/cancel - Hủy phiếu điều chuyển
  router.post('/:id/cancel', requireAuth, requireInventoryPermission('ADJUST'), (req, res) =>
    controller.cancelTransfer(req, res),
  );

  return router;
}
