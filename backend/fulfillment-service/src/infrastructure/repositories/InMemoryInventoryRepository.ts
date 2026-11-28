import { SkuInventory, InventoryLedgerEntry } from '../../domain/entities/Inventory';
import { Warehouse } from '../../domain/entities/Warehouse';
import {
  IInventoryRepository,
  InventorySearchCriteria,
  InventorySearchPage,
} from '../../domain/repositories/IInventoryRepository';
import { loadSeedInventory } from '../seeds/fulfillmentSeedLoader';

export class InMemoryInventoryRepository implements IInventoryRepository {
  private inventories: Map<string, SkuInventory> = new Map();
  private ledgers: InventoryLedgerEntry[] = [];
  private warehouses: Map<string, Warehouse> = new Map();

  constructor() {
    this.seedWarehouses();
    this.seedInitialData();
  }

  private seedWarehouses(): void {
    const defaultWarehouses = [
      new Warehouse({
        id: '1',
        code: 'WH_001',
        name: 'Kho Tổng TP.HCM',
        address: 'Khu Công Nghệ Cao, TP. Thủ Đức',
        city: 'Hồ Chí Minh',
        isActive: true,
      }),
      new Warehouse({
        id: '2',
        code: 'WH_002',
        name: 'Kho Phân Phối Hà Nội',
        address: 'Khu Công Nghiệp Thăng Long, Đông Anh',
        city: 'Hà Nội',
        isActive: true,
      }),
      new Warehouse({
        id: '3',
        code: 'WH_003',
        name: 'Kho Miền Trung - Đà Nẵng',
        address: 'Khu Công Nghiệp Hòa Khánh, Quận Liên Chiểu',
        city: 'Đà Nẵng',
        isActive: true,
      }),
    ];

    for (const w of defaultWarehouses) {
      this.warehouses.set(w.code, w);
    }
  }

  private seedInitialData(): void {
    const samples = loadSeedInventory();
    for (const inv of samples) {
      const key = `${inv.sku.toUpperCase()}_${inv.warehouseId}`;
      this.inventories.set(key, inv);
    }

    // Nạp tồn kho bổ sung cho Kho Hà Nội (WH_002) và Đà Nẵng (WH_003)
    const hnWarehouse = this.warehouses.get('WH_002');
    if (hnWarehouse) {
      const hnInv = new SkuInventory({
        id: 'inv_wh002_macbook',
        sku: 'NX-MACBOOK-AIR-M2-HN',
        productName: 'MacBook Air M2 13.6 inch Midnight (Kho HN)',
        warehouseId: 'WH_002',
        warehouseName: hnWarehouse.name,
        onHand: 30,
        reserved: 5,
        quarantineQuantity: 2,
        damagedQuantity: 1,
      });
      this.inventories.set(`${hnInv.sku.toUpperCase()}_${hnInv.warehouseId}`, hnInv);
    }

    const dnWarehouse = this.warehouses.get('WH_003');
    if (dnWarehouse) {
      const dnInv = new SkuInventory({
        id: 'inv_wh003_airpods',
        sku: 'NX-AIRPODS-PRO-2',
        productName: 'Tai nghe không dây AirPods Pro 2',
        warehouseId: 'WH_003',
        warehouseName: dnWarehouse.name,
        onHand: 25,
        reserved: 0,
        quarantineQuantity: 0,
        damagedQuantity: 0,
      });
      this.inventories.set(`${dnInv.sku.toUpperCase()}_${dnInv.warehouseId}`, dnInv);
    }
  }

  public async findBySkuAndWarehouse(
    sku: string,
    warehouseId: string = SkuInventory.DEFAULT_WAREHOUSE_ID,
  ): Promise<SkuInventory | null> {
    const key = `${sku.trim().toUpperCase()}_${warehouseId.trim().toUpperCase()}`;
    return this.inventories.get(key) || null;
  }

  public async search(criteria: InventorySearchCriteria): Promise<InventorySearchPage> {
    let items = Array.from(this.inventories.values());

    if (criteria.sku && criteria.sku.trim()) {
      const searchSku = criteria.sku.trim().toLowerCase();
      items = items.filter(
        (i) =>
          i.sku.toLowerCase().includes(searchSku) ||
          i.productName.toLowerCase().includes(searchSku),
      );
    }

    if (criteria.warehouseId && criteria.warehouseId.trim() && criteria.warehouseId !== 'ALL') {
      const targetWarehouse = criteria.warehouseId.trim().toLowerCase();
      items = items.filter(
        (i) =>
          i.warehouseId.toLowerCase() === targetWarehouse ||
          i.warehouseName.toLowerCase().includes(targetWarehouse),
      );
    }

    const total = items.length;
    const page = Math.max(1, criteria.page || 1);
    const limit = Math.max(1, Math.min(100, criteria.limit || 10));
    const totalPages = Math.ceil(total / limit) || 1;
    const offset = (page - 1) * limit;

    const pagedItems = items.slice(offset, offset + limit);

    return {
      items: pagedItems,
      total,
      page,
      limit,
      totalPages,
    };
  }

  public async save(inventory: SkuInventory, ledger?: InventoryLedgerEntry): Promise<void> {
    const key = `${inventory.sku.toUpperCase()}_${inventory.warehouseId.toUpperCase()}`;
    this.inventories.set(key, inventory);

    if (ledger) {
      this.ledgers.unshift(ledger);
    }
  }

  public async getLedger(sku?: string): Promise<InventoryLedgerEntry[]> {
    if (!sku) return [...this.ledgers];
    return this.ledgers.filter((l) => l.sku.toLowerCase() === sku.trim().toLowerCase());
  }

  public async listWarehouses(): Promise<Warehouse[]> {
    return Array.from(this.warehouses.values()).filter((w) => w.isActive);
  }

  public async createWarehouse(warehouse: Warehouse): Promise<Warehouse> {
    const code = warehouse.code.trim().toUpperCase();
    if (this.warehouses.has(code)) {
      throw new Error(`Kho với mã "${code}" đã tồn tại trong hệ thống.`);
    }
    this.warehouses.set(code, warehouse);
    return warehouse;
  }

  public async findWarehouseByCode(code: string): Promise<Warehouse | null> {
    return this.warehouses.get(code.trim().toUpperCase()) || null;
  }
}
