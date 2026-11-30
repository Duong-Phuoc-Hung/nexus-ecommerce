import { Request, Response } from 'express';
import { CreateWarehouseTransferUseCase } from '../../../application/use-cases/CreateWarehouseTransferUseCase';
import { DispatchWarehouseTransferUseCase } from '../../../application/use-cases/DispatchWarehouseTransferUseCase';
import { ReceiveWarehouseTransferUseCase } from '../../../application/use-cases/ReceiveWarehouseTransferUseCase';
import { CancelWarehouseTransferUseCase } from '../../../application/use-cases/CancelWarehouseTransferUseCase';
import { ListWarehouseTransfersUseCase } from '../../../application/use-cases/ListWarehouseTransfersUseCase';
import { GetWarehouseTransferDetailUseCase } from '../../../application/use-cases/GetWarehouseTransferDetailUseCase';
import { AuthenticatedRequest } from '../../../infrastructure/security/auth';

export class WarehouseTransferController {
  constructor(
    private readonly createTransferUseCase: CreateWarehouseTransferUseCase,
    private readonly dispatchTransferUseCase: DispatchWarehouseTransferUseCase,
    private readonly receiveTransferUseCase: ReceiveWarehouseTransferUseCase,
    private readonly cancelTransferUseCase: CancelWarehouseTransferUseCase,
    private readonly listTransfersUseCase: ListWarehouseTransfersUseCase,
    private readonly getTransferDetailUseCase: GetWarehouseTransferDetailUseCase,
  ) {}

  /**
   * GET /api/v1/fulfillments/transfers
   * Tra cứu danh sách các phiếu điều chuyển kho (SRS 3.6.1).
   */
  public async listTransfers(req: Request, res: Response): Promise<void> {
    try {
      const warehouseCode =
        typeof req.query.warehouseCode === 'string' ? req.query.warehouseCode : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 15;

      const result = await this.listTransfersUseCase.execute({
        warehouseCode,
        status,
        page,
        limit,
      });

      res.status(200).json({
        success: true,
        data: result.items,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
        },
      });
    } catch (error: any) {
      console.error('[WarehouseTransferController.listTransfers Error]:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Không thể tải danh sách phiếu điều chuyển kho.',
      });
    }
  }

  /**
   * GET /api/v1/fulfillments/transfers/:id
   * Chi tiết phiếu điều chuyển kho theo ID hoặc transferCode.
   */
  public async getTransfer(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '').trim();
      const result = await this.getTransferDetailUseCase.execute(id);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error: any) {
      res.status(404).json({
        success: false,
        error: error.message || 'Không tìm thấy phiếu điều chuyển kho.',
      });
    }
  }

  /**
   * POST /api/v1/fulfillments/transfers
   * Lập phiếu điều chuyển kho mới (PENDING).
   */
  public async createTransfer(req: Request, res: Response): Promise<void> {
    try {
      const { fromWarehouseCode, toWarehouseCode, items, reason, notes } = req.body || {};
      const createdById = (req as AuthenticatedRequest).user?.sub;

      const result = await this.createTransferUseCase.execute({
        fromWarehouseCode,
        toWarehouseCode,
        items,
        reason,
        notes,
        createdById,
      });

      res.status(201).json({
        success: true,
        message: `Đã tạo phiếu điều chuyển kho "${result.transferCode}" thành công.`,
        data: result,
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: error.message || 'Không thể lập phiếu điều chuyển kho.',
      });
    }
  }

  /**
   * POST /api/v1/fulfillments/transfers/:id/dispatch
   * Xuất kho bắt đầu vận chuyển: PENDING -> IN_TRANSIT.
   */
  public async dispatchTransfer(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '').trim();
      const { notes } = req.body || {};
      const dispatchedById = (req as AuthenticatedRequest).user?.sub;

      const result = await this.dispatchTransferUseCase.execute({
        transferId: id,
        dispatchedById,
        notes,
      });

      res.status(200).json({
        success: true,
        message: `Đã xuất kho điều chuyển "${result.transferCode}" thành công. Hàng đang trong trạng thái vận chuyển (IN_TRANSIT).`,
        data: result,
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: error.message || 'Không thể xuất kho điều chuyển.',
      });
    }
  }

  /**
   * POST /api/v1/fulfillments/transfers/:id/receive
   * Nghiệm thu nhập kho đích: IN_TRANSIT -> COMPLETED.
   */
  public async receiveTransfer(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '').trim();
      const { notes } = req.body || {};
      const receivedById = (req as AuthenticatedRequest).user?.sub;

      const result = await this.receiveTransferUseCase.execute({
        transferId: id,
        receivedById,
        notes,
      });

      res.status(200).json({
        success: true,
        message: `Đã nghiệm thu nhập kho "${result.transferCode}" thành công. Hàng đã được ghi nhận vào kho đích (COMPLETED).`,
        data: result,
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: error.message || 'Không thể nghiệm thu nhập kho điều chuyển.',
      });
    }
  }

  /**
   * POST /api/v1/fulfillments/transfers/:id/cancel
   * Hủy phiếu điều chuyển: PENDING | IN_TRANSIT -> CANCELLED.
   */
  public async cancelTransfer(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '').trim();
      const { reason } = req.body || {};
      const cancelledById = (req as AuthenticatedRequest).user?.sub;

      const result = await this.cancelTransferUseCase.execute({
        transferId: id,
        cancelledById,
        reason,
      });

      res.status(200).json({
        success: true,
        message: `Đã hủy phiếu điều chuyển "${result.transferCode}".`,
        data: result,
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: error.message || 'Không thể hủy phiếu điều chuyển.',
      });
    }
  }
}
