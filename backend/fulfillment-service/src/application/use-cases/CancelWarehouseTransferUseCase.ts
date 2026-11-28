import { IWarehouseTransferRepository } from '../../domain/repositories/IWarehouseTransferRepository';
import { IInventoryRepository } from '../../domain/repositories/IInventoryRepository';

export interface CancelWarehouseTransferRequest {
  transferId: string;
  cancelledById?: string;
  reason?: string;
}

export class CancelWarehouseTransferUseCase {
  constructor(
    private readonly warehouseTransferRepository: IWarehouseTransferRepository,
    private readonly inventoryRepository: IInventoryRepository,
  ) {}

  public async execute(request: CancelWarehouseTransferRequest) {
    const { transferId, cancelledById, reason } = request;

    const transfer = await this.warehouseTransferRepository.findById(transferId);
    if (!transfer) {
      throw new Error(`Không tìm thấy phiếu điều chuyển với ID "${transferId}".`);
    }

    const previousStatus = transfer.status;
    if (previousStatus === 'COMPLETED') {
      throw new Error('Không thể hủy phiếu điều chuyển đã hoàn thành (COMPLETED).');
    }
    if (previousStatus === 'CANCELLED') {
      throw new Error('Phiếu điều chuyển này đã bị hủy trước đó.');
    }

    // Nếu phiếu đã xuất kho (IN_TRANSIT) thì phải hoàn trả hàng về kho nguồn
    if (previousStatus === 'IN_TRANSIT') {
      for (const item of transfer.items) {
        const inv = await this.inventoryRepository.findBySkuAndWarehouse(
          item.skuCode,
          transfer.fromWarehouseCode,
        );

        if (inv) {
          const ledger = inv.adjust(
            'TRANSFER_CANCEL_RETURN',
            item.quantity,
            `Hoàn trả tồn kho do hủy phiếu điều chuyển ${transfer.transferCode}. Lý do: ${reason || 'Không nêu'}`,
          );
          ledger.operatorId = cancelledById;

          await this.inventoryRepository.save(inv, ledger);
        }
      }
    }

    // Cập nhật trạng thái CANCELLED
    transfer.cancel(reason);
    await this.warehouseTransferRepository.save(transfer);

    return transfer.toResponseDto();
  }
}
