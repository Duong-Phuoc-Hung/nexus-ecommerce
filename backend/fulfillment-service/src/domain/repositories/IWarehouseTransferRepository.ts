import { WarehouseTransfer } from '../entities/WarehouseTransfer';

export interface WarehouseTransferSearchCriteria {
  warehouseCode?: string;
  status?: string;
  page?: number;
  limit?: number;
}

export interface WarehouseTransferSearchPage {
  items: WarehouseTransfer[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface IWarehouseTransferRepository {
  create(transfer: WarehouseTransfer): Promise<WarehouseTransfer>;
  findById(id: string): Promise<WarehouseTransfer | null>;
  findByCode(transferCode: string): Promise<WarehouseTransfer | null>;
  search(criteria: WarehouseTransferSearchCriteria): Promise<WarehouseTransferSearchPage>;
  save(transfer: WarehouseTransfer): Promise<void>;
}
