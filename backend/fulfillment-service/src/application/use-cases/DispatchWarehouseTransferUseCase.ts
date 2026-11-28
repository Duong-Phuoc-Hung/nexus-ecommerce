import { IWarehouseTransferRepository } from '../../domain/repositories/IWarehouseTransferRepository';
import { IInventoryRepository } from '../../domain/repositories/IInventoryRepository';

export interface DispatchWarehouseTransferRequest {
  transferId: string;
  dispatchedById?: string;
  notes?: string;
}

export class DispatchWarehouseTransferUseCase {
  constructor(
    private readonly warehouseTransferRepository: IWarehouseTransferRepository,
    private readonly inventoryRepository: IInventoryRepository,
  ) {}

  public async execute(request: DispatchWarehouseTransferRequest) {
    const { transferId, dispatchedById, notes } = request;

    const transfer = await this.warehouseTransferRepository.findById(transferId);
    if (!transfer) {
      throw new Error(`Không tìm thấy phiếu điều chuyển với ID "${transferId}".`);
    }

    if (transfer.status !== 'PENDING') {
      throw new Error(
        `Không thể xuất kho điều chuyển phiếu ở trạng thái "${transfer.status}". Chỉ cho phép xuất phiếu "PENDING".`,
      );
    }

    // 1. Trừ tồn kho tại kho xuất cho từng SKU
    for (const item of transfer.items) {
      const inv = await this.inventoryRepository.findBySkuAndWarehouse(
        item.skuCode,
        transfer.fromWarehouseCode,
      );

      if (!inv) {
        throw new Error(
          `Không tìm thấy dữ liệu tồn kho cho SKU "${item.skuCode}" tại kho xuất "${transfer.fromWarehouseCode}".`,
        );
      }

      const ledger = inv.adjust(
        'TRANSFER_OUT',
        item.quantity,
        `Xuất kho điều chuyển mã ${transfer.transferCode} sang kho ${transfer.toWarehouseCode}`,
      );
      ledger.operatorId = dispatchedById;

      await this.inventoryRepository.save(inv, ledger);
    }

    // 2. Cập nhật trạng thái phiếu điều chuyển sang IN_TRANSIT
    transfer.dispatch();
    if (notes && notes.trim()) {
      (transfer as any)._notes = transfer.notes
        ? `${transfer.notes} | ${notes.trim()}`
        : notes.trim();
    }

    await this.warehouseTransferRepository.save(transfer);
    return transfer.toResponseDto();
  }
}
