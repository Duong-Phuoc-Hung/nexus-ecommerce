import { WarehouseTransfer } from '../../domain/entities/WarehouseTransfer';
import { IWarehouseTransferRepository } from '../../domain/repositories/IWarehouseTransferRepository';
import { IInventoryRepository } from '../../domain/repositories/IInventoryRepository';

export interface CreateWarehouseTransferItemRequest {
  skuCode: string;
  productName?: string;
  quantity: number;
  notes?: string;
}

export interface CreateWarehouseTransferRequest {
  fromWarehouseCode: string;
  toWarehouseCode: string;
  items: CreateWarehouseTransferItemRequest[];
  reason?: string;
  notes?: string;
  createdById?: string;
}

export class CreateWarehouseTransferUseCase {
  constructor(
    private readonly warehouseTransferRepository: IWarehouseTransferRepository,
    private readonly inventoryRepository: IInventoryRepository,
  ) {}

  public async execute(request: CreateWarehouseTransferRequest) {
    const { fromWarehouseCode, toWarehouseCode, items, reason, notes, createdById } = request;

    const fromCode = (fromWarehouseCode || '').trim().toUpperCase();
    const toCode = (toWarehouseCode || '').trim().toUpperCase();

    if (!fromCode || !toCode) {
      throw new Error('Kho xuất và kho nhập không được để trống.');
    }
    if (fromCode === toCode) {
      throw new Error('Kho xuất và kho nhập không được trùng nhau.');
    }
    if (!items || items.length === 0) {
      throw new Error('Phiếu điều chuyển phải có ít nhất 1 mặt hàng (SKU).');
    }

    const fromWh = await this.inventoryRepository.findWarehouseByCode(fromCode);
    if (!fromWh) {
      throw new Error(`Kho xuất "${fromCode}" không tồn tại trong hệ thống.`);
    }

    const toWh = await this.inventoryRepository.findWarehouseByCode(toCode);
    if (!toWh) {
      throw new Error(`Kho nhập "${toCode}" không tồn tại trong hệ thống.`);
    }

    // Xác thực số lượng khả dụng ở kho nguồn
    for (const item of items) {
      const sku = (item.skuCode || '').trim().toUpperCase();
      if (!sku) {
        throw new Error('Mã SKU không được để trống.');
      }
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new Error(`Số lượng chuyển cho SKU "${sku}" phải là số nguyên dương lớn hơn 0.`);
      }

      const inv = await this.inventoryRepository.findBySkuAndWarehouse(sku, fromCode);
      if (!inv) {
        throw new Error(`SKU "${sku}" không có dữ liệu tồn kho tại kho xuất "${fromCode}".`);
      }
      if (inv.available < item.quantity) {
        throw new Error(
          `Không thể lập phiếu chuyển kho: SKU "${sku}" tại "${fromCode}" chỉ còn ${inv.available} hàng khả dụng (yêu cầu chuyển: ${item.quantity}).`,
        );
      }
    }

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
    const randSuffix = Math.floor(1000 + Math.random() * 9000);
    const transferCode = `WT-${dateStr}-${randSuffix}`;
    const id = `trf_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const transfer = new WarehouseTransfer({
      id,
      transferCode,
      fromWarehouseCode: fromCode,
      fromWarehouseName: fromWh.name,
      toWarehouseCode: toCode,
      toWarehouseName: toWh.name,
      status: 'PENDING',
      items: items.map((it) => ({
        skuCode: it.skuCode.trim().toUpperCase(),
        productName: it.productName || it.skuCode,
        quantity: it.quantity,
        notes: it.notes,
      })),
      reason,
      notes,
      createdById,
      createdAt: now,
      updatedAt: now,
    });

    const saved = await this.warehouseTransferRepository.create(transfer);
    return saved.toResponseDto();
  }
}
