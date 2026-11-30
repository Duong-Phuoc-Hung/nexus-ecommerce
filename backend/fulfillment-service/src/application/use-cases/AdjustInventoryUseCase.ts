import { SkuInventory, InventoryAdjustmentType } from '../../domain/entities/Inventory';
import { IInventoryRepository } from '../../domain/repositories/IInventoryRepository';
import { SkuInventoryDto } from './GetSkuInventoryUseCase';

export interface AdjustInventoryRequest {
  sku: string;
  warehouseId?: string;
  adjustmentType: string;
  quantity: number;
  reason: string;
  operatorId?: string;
}

export interface AdjustInventoryResult {
  success: boolean;
  message: string;
  data: SkuInventoryDto;
  ledgerId: string;
}

/**
 * UseCase: AdjustInventoryUseCase
 * Điều chỉnh số lượng tồn kho theo thực tế kiểm kê tại kho (SRS 3.6.1).
 * Hỗ trợ các hình thức:
 * - STOCK_IN: Nhập thêm hàng vào kho
 * - STOCK_OUT: Xuất kho
 * - DAMAGE: Đánh dấu hàng hư hỏng
 * - QUARANTINE: Chuyển hàng vào diện cách ly / chờ thẩm định
 * - RELEASE_QUARANTINE: Giải phóng hàng cách ly đạt chuẩn về khả dụng
 * - DISPOSE_DAMAGED: Thanh lý / tiêu hủy hàng hỏng
 * - TRANSFER_OUT / TRANSFER_IN: Điều chuyển kho
 * Quyền thực hiện: SELLER, ADMIN, SUPPORT_STAFF.
 * Cơ chế: Lưu sổ cái biến động (Append-Only Inventory Ledger) và ngăn chặn bán âm (ALLOW_OVERSELL: false).
 */
export class AdjustInventoryUseCase {
  constructor(private readonly inventoryRepository: IInventoryRepository) {}

  public async execute(request: AdjustInventoryRequest): Promise<AdjustInventoryResult> {
    const { sku, warehouseId, adjustmentType, quantity, reason, operatorId } = request;

    if (!sku || !sku.trim()) {
      throw new Error('Mã SKU sản phẩm không được để trống.');
    }

    const validTypes: InventoryAdjustmentType[] = [
      'STOCK_IN',
      'STOCK_OUT',
      'DAMAGE',
      'QUARANTINE',
      'RELEASE_QUARANTINE',
      'DISPOSE_DAMAGED',
      'TRANSFER_OUT',
      'TRANSFER_IN',
      'TRANSFER_CANCEL_RETURN',
    ];
    const normalizedType = (adjustmentType || '').trim().toUpperCase() as InventoryAdjustmentType;
    if (!validTypes.includes(normalizedType)) {
      throw new Error(
        `Loại điều chỉnh '${adjustmentType}' không hợp lệ. Các loại hỗ trợ: ${validTypes.join(', ')}.`,
      );
    }

    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error('Số lượng điều chỉnh (quantity) phải là số nguyên dương lớn hơn 0.');
    }

    if (!reason || !reason.trim()) {
      throw new Error(
        'Lý do điều chỉnh kho (reason) là bắt buộc cho mục đích kiểm kê và kiểm toán.',
      );
    }

    const targetWarehouseId = warehouseId?.trim() || SkuInventory.DEFAULT_WAREHOUSE_ID;
    let inventory = await this.inventoryRepository.findBySkuAndWarehouse(
      sku.trim(),
      targetWarehouseId,
    );

    if (!inventory) {
      if (normalizedType === 'STOCK_IN' || normalizedType === 'TRANSFER_IN') {
        const wh = await this.inventoryRepository.findWarehouseByCode(targetWarehouseId);
        inventory = new SkuInventory({
          id: `inv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          sku: sku.trim().toUpperCase(),
          productName: sku.trim().toUpperCase(),
          warehouseId: targetWarehouseId,
          warehouseName: wh ? wh.name : targetWarehouseId,
          onHand: 0,
          reserved: 0,
          quarantineQuantity: 0,
          damagedQuantity: 0,
        });
      } else {
        throw new Error(
          `Không tìm thấy dữ liệu tồn kho cho SKU '${sku}' tại kho '${targetWarehouseId}'.`,
        );
      }
    }

    // Thực thi điều chỉnh và sinh bản ghi sổ cái biến động
    const ledger = inventory.adjust(normalizedType, quantity, reason);
    ledger.operatorId = operatorId;

    await this.inventoryRepository.save(inventory, ledger);

    return {
      success: true,
      message: `Đã điều chỉnh tồn kho thành công theo hình thức '${normalizedType}'. Số lượng khả dụng hiện tại: ${inventory.available}.`,
      data: inventory.toResponseDto(),
      ledgerId: ledger.id,
    };
  }
}
