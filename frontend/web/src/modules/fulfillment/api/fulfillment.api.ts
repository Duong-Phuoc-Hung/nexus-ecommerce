export type SkuInventoryItem = {
  id?: string;
  sku: string;
  productName: string;
  warehouseId: string;
  warehouseName: string;
  onHand: number;
  reserved: number;
  available: number;
  quarantineQuantity?: number;
  damagedQuantity?: number;
  unavailableQuantity?: number;
  updatedAt?: string;
};

export type Warehouse = {
  id: string;
  numericId?: string;
  code: string;
  name: string;
  address: string;
  city: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type WarehouseTransferStatus = 'PENDING' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELLED';

export type WarehouseTransferItem = {
  id?: string;
  transferId?: string;
  skuCode: string;
  productName?: string;
  quantity: number;
  notes?: string;
};

export type WarehouseTransfer = {
  id: string;
  transferCode: string;
  fromWarehouseCode: string;
  fromWarehouseName?: string;
  toWarehouseCode: string;
  toWarehouseName?: string;
  status: WarehouseTransferStatus;
  items: WarehouseTransferItem[];
  totalQuantity: number;
  reason?: string;
  notes?: string;
  createdById?: string;
  dispatchedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  createdAt: string;
  updatedAt: string;
};

import { requestApi } from '@/lib/axios/api-client';
import { unwrap, type RequestApi } from '@/lib/axios/http';
import type { Shipment } from '../types/shipment.types';
import type { PageResult } from '@/modules/commerce/types/order.types';

export function createFulfillmentApi(request: RequestApi) {
  return {
    async listShipments(
      query: { query?: string; status?: string; page?: number; limit?: number },
      signal?: AbortSignal,
    ): Promise<PageResult<Shipment>> {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query))
        if (value !== undefined && value !== '') params.set(key, String(value));
      const raw = (await request(`/fulfillments/shipments?${params}`, { signal })) as Record<
        string,
        unknown
      >;
      const pagination = (raw.pagination ?? {}) as Record<string, unknown>;
      const data = Array.isArray(raw.data) ? (raw.data as Shipment[]) : [];
      return {
        items: data,
        page: Number(pagination.page ?? 1),
        limit: Number(pagination.limit ?? data.length),
        total: Number(pagination.total ?? data.length),
        totalPages: Number(pagination.totalPages ?? 1),
      };
    },
    async getShipment(id: string, signal?: AbortSignal) {
      return unwrap<Shipment>(
        await request(`/fulfillments/shipments/${encodeURIComponent(id)}`, { signal }),
      );
    },
    async updateShipmentStatus(
      id: string,
      input: { status: string; location?: string; note?: string },
    ) {
      return unwrap<Shipment>(
        await request(`/fulfillments/shipments/${encodeURIComponent(id)}/status`, {
          method: 'PATCH',
          body: input,
        }),
      );
    },
    async overrideShipment(
      id: string,
      input: {
        carrier?: string;
        trackingCode?: string;
        shippingAddress?: string;
        city?: string;
        status?: string;
        reason: string;
      },
    ) {
      return unwrap<Shipment>(
        await request(`/fulfillments/shipments/${encodeURIComponent(id)}/override`, {
          method: 'PATCH',
          body: input,
        }),
      );
    },
    async listInventory(
      query: { sku?: string; warehouseId?: string; page?: number; limit?: number } = {},
      signal?: AbortSignal,
    ): Promise<SkuInventoryItem[]> {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== '') params.set(key, String(value));
      }
      const raw = await request<{ success: boolean; data: SkuInventoryItem[] }>(
        `/fulfillments/inventory${params.toString() ? `?${params.toString()}` : ''}`,
        { signal },
      );
      return unwrap<SkuInventoryItem[]>(raw);
    },
    async adjustInventory(input: {
      sku: string;
      warehouseId?: string;
      adjustmentType:
        | 'STOCK_IN'
        | 'STOCK_OUT'
        | 'DAMAGE'
        | 'QUARANTINE'
        | 'RELEASE_QUARANTINE'
        | 'DISPOSE_DAMAGED';
      quantity: number;
      reason: string;
    }): Promise<{
      sku: string;
      productName: string;
      warehouseId: string;
      warehouseName: string;
      onHand: number;
      reserved: number;
      available: number;
      quarantineQuantity?: number;
      damagedQuantity?: number;
      unavailableQuantity?: number;
    }> {
      const raw = await request<{
        success: boolean;
        data: {
          sku: string;
          productName: string;
          warehouseId: string;
          warehouseName: string;
          onHand: number;
          reserved: number;
          available: number;
          quarantineQuantity?: number;
          damagedQuantity?: number;
          unavailableQuantity?: number;
        };
      }>('/fulfillments/inventory/adjust', {
        method: 'POST',
        body: input,
      });
      return unwrap(raw);
    },
    async listWarehouses(signal?: AbortSignal): Promise<Warehouse[]> {
      const raw = await request<{ success: boolean; data: Warehouse[] }>(
        '/fulfillments/inventory/warehouses',
        { signal },
      );
      return unwrap<Warehouse[]>(raw);
    },
    async createWarehouse(input: {
      code: string;
      name: string;
      address: string;
      city: string;
    }): Promise<Warehouse> {
      const raw = await request<{ success: boolean; data: Warehouse }>(
        '/fulfillments/inventory/warehouses',
        {
          method: 'POST',
          body: input,
        },
      );
      return unwrap<Warehouse>(raw);
    },
    async listTransfers(
      query: { warehouseCode?: string; status?: string; page?: number; limit?: number } = {},
      signal?: AbortSignal,
    ): Promise<PageResult<WarehouseTransfer>> {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== '') params.set(key, String(value));
      }
      const raw = (await request(
        `/fulfillments/transfers${params.toString() ? `?${params.toString()}` : ''}`,
        { signal },
      )) as Record<string, unknown>;
      const pagination = (raw.pagination ?? {}) as Record<string, unknown>;
      const data = Array.isArray(raw.data) ? (raw.data as WarehouseTransfer[]) : [];
      return {
        items: data,
        page: Number(pagination.page ?? 1),
        limit: Number(pagination.limit ?? data.length),
        total: Number(pagination.total ?? data.length),
        totalPages: Number(pagination.totalPages ?? 1),
      };
    },
    async getTransfer(id: string, signal?: AbortSignal): Promise<WarehouseTransfer> {
      return unwrap<WarehouseTransfer>(
        await request(`/fulfillments/transfers/${encodeURIComponent(id)}`, { signal }),
      );
    },
    async createTransfer(input: {
      fromWarehouseCode: string;
      toWarehouseCode: string;
      items: { skuCode: string; productName?: string; quantity: number; notes?: string }[];
      reason?: string;
      notes?: string;
    }): Promise<WarehouseTransfer> {
      const raw = await request<{ success: boolean; data: WarehouseTransfer }>(
        '/fulfillments/transfers',
        {
          method: 'POST',
          body: input,
        },
      );
      return unwrap<WarehouseTransfer>(raw);
    },
    async dispatchTransfer(id: string, input?: { notes?: string }): Promise<WarehouseTransfer> {
      const raw = await request<{ success: boolean; data: WarehouseTransfer }>(
        `/fulfillments/transfers/${encodeURIComponent(id)}/dispatch`,
        {
          method: 'POST',
          body: input || {},
        },
      );
      return unwrap<WarehouseTransfer>(raw);
    },
    async receiveTransfer(id: string, input?: { notes?: string }): Promise<WarehouseTransfer> {
      const raw = await request<{ success: boolean; data: WarehouseTransfer }>(
        `/fulfillments/transfers/${encodeURIComponent(id)}/receive`,
        {
          method: 'POST',
          body: input || {},
        },
      );
      return unwrap<WarehouseTransfer>(raw);
    },
    async cancelTransfer(id: string, input?: { reason?: string }): Promise<WarehouseTransfer> {
      const raw = await request<{ success: boolean; data: WarehouseTransfer }>(
        `/fulfillments/transfers/${encodeURIComponent(id)}/cancel`,
        {
          method: 'POST',
          body: input || {},
        },
      );
      return unwrap<WarehouseTransfer>(raw);
    },
  };
}
export const fulfillmentApi = createFulfillmentApi(requestApi);
