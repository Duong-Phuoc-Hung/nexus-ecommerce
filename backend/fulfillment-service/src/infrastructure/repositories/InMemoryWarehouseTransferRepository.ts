import { WarehouseTransfer } from '../../domain/entities/WarehouseTransfer';
import {
  IWarehouseTransferRepository,
  WarehouseTransferSearchCriteria,
  WarehouseTransferSearchPage,
} from '../../domain/repositories/IWarehouseTransferRepository';

export class InMemoryWarehouseTransferRepository implements IWarehouseTransferRepository {
  private transfers: Map<string, WarehouseTransfer> = new Map();

  constructor() {
    this.seedSampleTransfers();
  }

  private seedSampleTransfers(): void {
    const sample = new WarehouseTransfer({
      id: 'trf_01hqz_seed_001',
      transferCode: 'WT-20261129-001',
      fromWarehouseCode: 'WH_001',
      fromWarehouseName: 'Kho Tổng TP.HCM',
      toWarehouseCode: 'WH_002',
      toWarehouseName: 'Kho Phân Phối Hà Nội',
      status: 'IN_TRANSIT',
      items: [
        {
          skuCode: 'NX-IPHONE-15-BLUE',
          productName: 'iPhone 15 128GB Xanh Lam',
          quantity: 10,
          notes: 'Điều chuyển bổ sung kho miền Bắc',
        },
      ],
      reason: 'Cân đối nhu cầu tồn kho thị trường Hà Nội',
      notes: 'Bưu tá vận chuyển liên tỉnh đường bộ',
      createdById: 'staff_wh_001',
      dispatchedAt: new Date(Date.now() - 3600 * 1000 * 4),
      createdAt: new Date(Date.now() - 3600 * 1000 * 5),
    });

    this.transfers.set(sample.id, sample);
  }

  public async create(transfer: WarehouseTransfer): Promise<WarehouseTransfer> {
    this.transfers.set(transfer.id, transfer);
    return transfer;
  }

  public async findById(id: string): Promise<WarehouseTransfer | null> {
    return this.transfers.get(id) || null;
  }

  public async findByCode(transferCode: string): Promise<WarehouseTransfer | null> {
    const trimmed = transferCode.trim().toUpperCase();
    for (const t of this.transfers.values()) {
      if (t.transferCode.trim().toUpperCase() === trimmed) {
        return t;
      }
    }
    return null;
  }

  public async search(
    criteria: WarehouseTransferSearchCriteria,
  ): Promise<WarehouseTransferSearchPage> {
    let items = Array.from(this.transfers.values());

    if (
      criteria.warehouseCode &&
      criteria.warehouseCode.trim() &&
      criteria.warehouseCode !== 'ALL'
    ) {
      const code = criteria.warehouseCode.trim().toUpperCase();
      items = items.filter((t) => t.fromWarehouseCode === code || t.toWarehouseCode === code);
    }

    if (criteria.status && criteria.status.trim() && criteria.status !== 'ALL') {
      const targetStatus = criteria.status.trim().toUpperCase();
      items = items.filter((t) => t.status === targetStatus);
    }

    // Sắp xếp mới nhất lên đầu
    items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const total = items.length;
    const page = Math.max(1, criteria.page || 1);
    const limit = Math.max(1, Math.min(100, criteria.limit || 10));
    const totalPages = Math.ceil(total / limit) || 1;
    const offset = (page - 1) * limit;

    return {
      items: items.slice(offset, offset + limit),
      total,
      page,
      limit,
      totalPages,
    };
  }

  public async save(transfer: WarehouseTransfer): Promise<void> {
    this.transfers.set(transfer.id, transfer);
  }
}
