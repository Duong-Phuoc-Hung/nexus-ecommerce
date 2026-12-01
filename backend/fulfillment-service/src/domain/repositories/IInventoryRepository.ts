import { SkuInventory, InventoryLedgerEntry } from '../entities/Inventory';
import { Warehouse } from '../entities/Warehouse';

export interface InventorySearchCriteria {
  sku?: string;
  warehouseId?: string;
  page?: number;
  limit?: number;
}

export interface InventorySearchPage {
  items: SkuInventory[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface IInventoryRepository {
  findBySkuAndWarehouse(sku: string, warehouseId?: string): Promise<SkuInventory | null>;
  search(criteria: InventorySearchCriteria): Promise<InventorySearchPage>;
  save(inventory: SkuInventory, ledger?: InventoryLedgerEntry): Promise<void>;
  getLedger(sku?: string): Promise<InventoryLedgerEntry[]>;
  listWarehouses(): Promise<Warehouse[]>;
  createWarehouse(warehouse: Warehouse): Promise<Warehouse>;
  findWarehouseByCode(code: string): Promise<Warehouse | null>;
}
