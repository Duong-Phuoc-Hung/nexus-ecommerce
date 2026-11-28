import { SkuInventory } from '../../domain/entities/Inventory';
import { IWarehouseTransferRepository } from '../../domain/repositories/IWarehouseTransferRepository';
import { IInventoryRepository } from '../../domain/repositories/IInventoryRepository';

export interface ReceiveWarehouseTransferRequest {
  transferId: string;
  receivedById?: string;
  notes?: string;
}

export class ReceiveWarehouseTransferUseCase {
  constructor(
    private readonly warehouseTransferRepository: IWarehouseTransferRepository,
    private readonly inventoryRepository: IInventoryRepository,
  ) {}

  public async execute(request: ReceiveWarehouseTransferRequest) {
    const { transferId, receivedById, notes } = request;

    const transfer = await this.warehouseTransferRepository.findById(transferId);
    if (!transfer) {
      throw new Error(`Không tìm thấy phiếu điều chuyển với ID "${transferId}".`);
    }

    if (transfer.status !== 'IN_TRANSIT') {
      throw new Error(
        `Không thể nghiệm thu nhập kho phiếu ở trạng thái "${transfer.status}". Chỉ cho phép nhập phiếu "IN_TRANSIT".`,
      );
    }

    // 1. Nhập tồn kho tại kho đích cho từng SKU
    for (const item of transfer.items) {
      let inv = await this.inventoryRepository.findBySkuAndWarehouse(
        item.skuCode,
        transfer.toWarehouseCode,
      );

      if (!inv) {
        // Tự động khởi tạo bản ghi tồn kho SKU tại kho đích nếu chưa từng có
        const toWh = await this.inventoryRepository.findWarehouseByCode(transfer.toWarehouseCode);
        inv = new SkuInventory({
          id: `inv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          sku: item.skuCode,
          productName: item.productName || item.skuCode,
          warehouseId: transfer.toWarehouseCode,
          warehouseName: toWh?.name || transfer.toWarehouseCode,
          onHand: 0,
          reserved: 0,
          quarantineQuantity: 0,
          damagedQuantity: 0,
        });
      }

      const ledger = inv.adjust(
        'TRANSFER_IN',
        item.quantity,
        `Nghiệm thu nhập kho từ phiếu điều chuyển ${transfer.transferCode} (Kho xuất: ${transfer.fromWarehouseCode})`,
      );
      ledger.operatorId = receivedById;

      await this.inventoryRepository.save(inv, ledger);
    }

    // 2. Cập nhật trạng thái phiếu điều chuyển sang COMPLETED
    transfer.receive();
    if (notes && notes.trim()) {
      (transfer as any)._notes = transfer.notes
        ? `${transfer.notes} | ${notes.trim()}`
        : notes.trim();
    }

    await this.warehouseTransferRepository.save(transfer);
    return transfer.toResponseDto();
  }
}
