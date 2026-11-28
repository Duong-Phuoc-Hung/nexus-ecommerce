'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Boxes,
  ChevronLeft,
  ChevronRight,
  History,
  RefreshCw,
  Search,
  SlidersHorizontal,
  ArrowRightLeft,
  Warehouse as WarehouseIcon,
  PlusCircle,
  CheckCircle2,
  Truck,
  XCircle,
  AlertTriangle,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { requestApi } from '@/lib/axios/api-client';
import { unwrap, userMessage } from '@/lib/axios/http';
import {
  fulfillmentApi,
  type Warehouse,
  type WarehouseTransfer,
  type WarehouseTransferStatus,
} from '@/modules/fulfillment/api/fulfillment.api';

type InventoryRow = {
  sku: string;
  productName: string;
  warehouseId: string;
  warehouseName: string;
  onHand: number;
  reserved: number;
  available: number;
  quarantineQuantity: number;
  damagedQuantity: number;
  unavailableQuantity: number;
  updatedAt?: string;
};

type WarehouseOption = {
  id: string;
  name: string;
  code?: string;
  city?: string;
  address?: string;
};

type LedgerEntry = {
  id: string;
  adjustmentType: string;
  delta: number;
  beforeOnHand: number;
  afterOnHand: number;
  referenceType?: string;
  referenceId?: string | null;
  reason?: string;
  operatorId?: string;
  createdAt: string;
};

export function AdminInventoryScreen() {
  const [activeTab, setActiveTab] = useState<'inventory' | 'transfers' | 'warehouses'>('inventory');

  // --- TAB 1: INVENTORY STATE ---
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [queryInput, setQueryInput] = useState('');
  const [skuSearch, setSkuSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'LOW' | 'OUT_OF_STOCK' | 'QUARANTINE'>(
    'ALL',
  );
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Adjust modal (Stock in/out, Quarantine, Damaged)
  const [adjustTarget, setAdjustTarget] = useState<InventoryRow | null>(null);
  const [adjustType, setAdjustType] = useState<
    'STOCK_IN' | 'STOCK_OUT' | 'DAMAGE' | 'QUARANTINE' | 'RELEASE_QUARANTINE' | 'DISPOSE_DAMAGED'
  >('STOCK_IN');
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustBusy, setAdjustBusy] = useState(false);
  const [adjustError, setAdjustError] = useState('');

  // Ledger modal
  const [ledgerTarget, setLedgerTarget] = useState<InventoryRow | null>(null);
  const [ledgerRows, setLedgerRows] = useState<LedgerEntry[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  // --- TAB 2: TRANSFERS STATE ---
  const [transfers, setTransfers] = useState<WarehouseTransfer[]>([]);
  const [transfersLoading, setTransfersLoading] = useState(false);
  const [transferFilterStatus, setTransferFilterStatus] = useState<string>('ALL');
  const [transferPage, setTransferPage] = useState(1);
  const [transferTotalPages, setTransferTotalPages] = useState(1);

  // Create Transfer modal
  const [createTransferOpen, setCreateTransferOpen] = useState(false);
  const [newTransferFrom, setNewTransferFrom] = useState('');
  const [newTransferTo, setNewTransferTo] = useState('');
  const [newTransferSku, setNewTransferSku] = useState('');
  const [newTransferQty, setNewTransferQty] = useState('5');
  const [newTransferReason, setNewTransferReason] = useState('');
  const [newTransferNotes, setNewTransferNotes] = useState('');
  const [createTransferBusy, setCreateTransferBusy] = useState(false);
  const [createTransferError, setCreateTransferError] = useState('');

  // Transfer action modal
  const [actionTransferTarget, setActionTransferTarget] = useState<WarehouseTransfer | null>(null);
  const [actionType, setActionType] = useState<'dispatch' | 'receive' | 'cancel'>('dispatch');
  const [actionNotes, setActionNotes] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  // --- TAB 3: WAREHOUSES STATE ---
  const [warehousesList, setWarehousesList] = useState<Warehouse[]>([]);
  const [warehousesLoading, setWarehousesLoading] = useState(false);
  const [createWarehouseOpen, setCreateWarehouseOpen] = useState(false);
  const [newWhCode, setNewWhCode] = useState('');
  const [newWhName, setNewWhName] = useState('');
  const [newWhAddress, setNewWhAddress] = useState('');
  const [newWhCity, setNewWhCity] = useState('');
  const [createWhBusy, setCreateWhBusy] = useState(false);
  const [createWhError, setCreateWhError] = useState('');

  // ================= LOAD DATA =================
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '15' });
      if (skuSearch) {
        qs.set('sku', skuSearch);
        qs.set('q', skuSearch);
      }
      if (warehouseFilter !== 'ALL') qs.set('warehouseId', warehouseFilter);

      const raw = await requestApi(`/fulfillments/inventory?${qs}`);
      const env = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      const data = unwrap<unknown>(raw);
      const list = Array.isArray(data)
        ? data
        : Array.isArray((data as Record<string, unknown>)?.items)
          ? ((data as Record<string, unknown>).items as unknown[])
          : [];
      const mapped: InventoryRow[] = (list as Array<Record<string, unknown>>).map((r, idx) => {
        const onHand = Number(r.onHand ?? 0);
        const reserved = Number(r.reserved ?? 0);
        const quarantineQuantity = Number(r.quarantineQuantity ?? 0);
        const damagedQuantity = Number(r.damagedQuantity ?? 0);
        const unavailableQuantity = Number(
          r.unavailableQuantity ?? quarantineQuantity + damagedQuantity,
        );
        return {
          sku: String(r.sku ?? `SKU-${idx}`),
          productName: String(r.productName ?? r.title ?? r.sku ?? 'Sản phẩm'),
          warehouseId: String(r.warehouseId ?? ''),
          warehouseName: String(r.warehouseName ?? r.warehouseId ?? 'Kho chính'),
          onHand,
          reserved,
          available: Number(r.available ?? Math.max(0, onHand - reserved)),
          quarantineQuantity,
          damagedQuantity,
          unavailableQuantity,
          updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : undefined,
        };
      });

      const filteredLocal =
        stockFilter === 'LOW'
          ? mapped.filter((r) => r.available > 0 && r.available <= 5)
          : stockFilter === 'OUT_OF_STOCK'
            ? mapped.filter((r) => r.available <= 0)
            : stockFilter === 'QUARANTINE'
              ? mapped.filter((r) => r.quarantineQuantity > 0 || r.damagedQuantity > 0)
              : mapped;
      setRows(filteredLocal);

      const pag = (env.pagination ?? (data as Record<string, unknown>)?.pagination ?? {}) as Record<
        string,
        unknown
      >;
      setTotalPages(Math.max(1, Number(pag.totalPages ?? 1)));
    } catch (err) {
      setError(userMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, skuSearch, stockFilter, warehouseFilter]);

  const loadWarehouses = useCallback(async () => {
    setWarehousesLoading(true);
    try {
      const list = await fulfillmentApi.listWarehouses();
      setWarehousesList(list);
      setWarehouses(
        list.map((w) => ({
          id: w.code,
          name: w.name,
          code: w.code,
          city: w.city,
          address: w.address,
        })),
      );
      if (list.length >= 2 && !newTransferFrom) {
        setNewTransferFrom(list[0].code);
        setNewTransferTo(list[1].code);
      }
    } catch {
      // Fallback nếu api chưa mở
    } finally {
      setWarehousesLoading(false);
    }
  }, [newTransferFrom]);

  const loadTransfers = useCallback(async () => {
    setTransfersLoading(true);
    try {
      const res = await fulfillmentApi.listTransfers({
        status: transferFilterStatus !== 'ALL' ? transferFilterStatus : undefined,
        page: transferPage,
        limit: 15,
      });
      setTransfers(res.items);
      setTransferTotalPages(res.totalPages || 1);
    } catch {
      setTransfers([]);
    } finally {
      setTransfersLoading(false);
    }
  }, [transferFilterStatus, transferPage]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadWarehouses();
  }, [loadWarehouses]);

  useEffect(() => {
    if (activeTab === 'transfers') {
      void loadTransfers();
    } else if (activeTab === 'warehouses') {
      void loadWarehouses();
    }
  }, [activeTab, loadTransfers, loadWarehouses]);

  // ================= ACTIONS =================
  async function openLedger(row: InventoryRow) {
    setLedgerTarget(row);
    setLedgerRows([]);
    setLedgerLoading(true);
    try {
      const qs = new URLSearchParams({ warehouseId: row.warehouseId, page: '1', limit: '20' });
      const raw = await requestApi(
        `/fulfillments/inventory/${encodeURIComponent(row.sku)}/ledger?${qs}`,
      );
      const data = unwrap<unknown>(raw);
      const list = Array.isArray(data)
        ? data
        : Array.isArray((data as Record<string, unknown>)?.items)
          ? ((data as Record<string, unknown>).items as unknown[])
          : [];
      setLedgerRows(
        (list as Array<Record<string, unknown>>).map((item, idx) => ({
          id: String(item.id ?? `ldg-${idx}`),
          adjustmentType: String(item.adjustmentType ?? item.transactionType ?? 'ADJUST'),
          delta: Number(item.delta ?? item.quantityChange ?? 0),
          beforeOnHand:
            item.beforeOnHand !== undefined && item.beforeOnHand !== null
              ? Number(item.beforeOnHand)
              : -1,
          afterOnHand:
            item.afterOnHand !== undefined && item.afterOnHand !== null
              ? Number(item.afterOnHand)
              : -1,
          referenceType: typeof item.referenceType === 'string' ? item.referenceType : undefined,
          referenceId: typeof item.referenceId === 'string' ? item.referenceId : null,
          reason: typeof item.reason === 'string' ? item.reason : undefined,
          operatorId: typeof item.operatorId === 'string' ? item.operatorId : undefined,
          createdAt: String(item.createdAt ?? ''),
        })),
      );
    } catch {
      setLedgerRows([]);
    } finally {
      setLedgerLoading(false);
    }
  }

  async function submitAdjust(e: FormEvent) {
    e.preventDefault();
    if (!adjustTarget || adjustBusy) return;
    setAdjustError('');
    const qty = Number(adjustQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setAdjustError('Số lượng điều chỉnh phải là số nguyên dương.');
      return;
    }
    if (adjustReason.trim().length < 5) {
      setAdjustError('Vui lòng nhập lý do điều chỉnh (tối thiểu 5 ký tự).');
      return;
    }

    setAdjustBusy(true);
    setNotice('');
    try {
      await fulfillmentApi.adjustInventory({
        sku: adjustTarget.sku,
        warehouseId: adjustTarget.warehouseId,
        adjustmentType: adjustType,
        quantity: qty,
        reason: adjustReason.trim(),
      });
      setNotice(`Đã cập nhật tồn kho SKU ${adjustTarget.sku} (${adjustType}).`);
      setAdjustTarget(null);
      setAdjustReason('');
      await load();
    } catch (err) {
      setAdjustError(userMessage(err));
    } finally {
      setAdjustBusy(false);
    }
  }

  async function handleCreateTransfer(e: FormEvent) {
    e.preventDefault();
    if (createTransferBusy) return;
    setCreateTransferError('');

    if (!newTransferFrom || !newTransferTo) {
      setCreateTransferError('Vui lòng chọn đầy đủ kho xuất và kho nhập.');
      return;
    }
    if (newTransferFrom === newTransferTo) {
      setCreateTransferError('Kho xuất và kho nhập không được trùng nhau.');
      return;
    }
    if (!newTransferSku.trim()) {
      setCreateTransferError('Vui lòng nhập mã SKU cần điều chuyển.');
      return;
    }
    const qty = Number(newTransferQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setCreateTransferError('Số lượng điều chuyển phải là số nguyên dương lớn hơn 0.');
      return;
    }

    setCreateTransferBusy(true);
    try {
      const res = await fulfillmentApi.createTransfer({
        fromWarehouseCode: newTransferFrom,
        toWarehouseCode: newTransferTo,
        items: [
          {
            skuCode: newTransferSku.trim().toUpperCase(),
            quantity: qty,
          },
        ],
        reason: newTransferReason.trim() || 'Điều chuyển cân đối kho theo kế hoạch',
        notes: newTransferNotes.trim(),
      });

      setNotice(`Đã lập thành công phiếu điều chuyển ${res.transferCode}.`);
      setCreateTransferOpen(false);
      setNewTransferSku('');
      setNewTransferReason('');
      setNewTransferNotes('');
      await loadTransfers();
      await load();
    } catch (err) {
      setCreateTransferError(userMessage(err));
    } finally {
      setCreateTransferBusy(false);
    }
  }

  async function handleTransferAction(e: FormEvent) {
    e.preventDefault();
    if (!actionTransferTarget || actionBusy) return;
    setActionError('');
    setActionBusy(true);

    try {
      if (actionType === 'dispatch') {
        await fulfillmentApi.dispatchTransfer(actionTransferTarget.id, {
          notes: actionNotes.trim(),
        });
        setNotice(
          `Đã xuất kho điều chuyển phiếu ${actionTransferTarget.transferCode} (Trạng thái: IN_TRANSIT).`,
        );
      } else if (actionType === 'receive') {
        await fulfillmentApi.receiveTransfer(actionTransferTarget.id, {
          notes: actionNotes.trim(),
        });
        setNotice(
          `Đã nghiệm thu nhập kho phiếu ${actionTransferTarget.transferCode} (Trạng thái: COMPLETED).`,
        );
      } else if (actionType === 'cancel') {
        await fulfillmentApi.cancelTransfer(actionTransferTarget.id, {
          reason: actionNotes.trim() || 'Hủy theo yêu cầu quản trị viên',
        });
        setNotice(`Đã hủy phiếu điều chuyển ${actionTransferTarget.transferCode}.`);
      }

      setActionTransferTarget(null);
      setActionNotes('');
      await loadTransfers();
      await load();
    } catch (err) {
      setActionError(userMessage(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCreateWarehouse(e: FormEvent) {
    e.preventDefault();
    if (createWhBusy) return;
    setCreateWhError('');

    if (!newWhCode.trim()) {
      setCreateWhError('Mã kho không được để trống.');
      return;
    }
    if (!newWhName.trim()) {
      setCreateWhError('Tên kho không được để trống.');
      return;
    }

    setCreateWhBusy(true);
    try {
      const res = await fulfillmentApi.createWarehouse({
        code: newWhCode.trim().toUpperCase(),
        name: newWhName.trim(),
        address: newWhAddress.trim(),
        city: newWhCity.trim(),
      });
      setNotice(`Đã tạo kho vật lý "${res.name}" (${res.code}) thành công.`);
      setCreateWarehouseOpen(false);
      setNewWhCode('');
      setNewWhName('');
      setNewWhAddress('');
      setNewWhCity('');
      await loadWarehouses();
    } catch (err) {
      setCreateWhError(userMessage(err));
    } finally {
      setCreateWhBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* HEADER & TABS NAVIGATION */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="admin-kicker">NEXUS / QUẢN TRỊ KHO BÃI &amp; CHUYỂN KHO</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Quản trị tồn kho đa kho (Multi-Warehouse)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi phân bổ hàng hóa đa điểm, điều chuyển kho nội bộ và phân loại hàng cách ly/hư
            hại (SRS 3.6.1).
          </p>
        </div>
        <div className="flex gap-2">
          {activeTab === 'transfers' && (
            <Button
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={() => {
                setCreateTransferError('');
                setCreateTransferOpen(true);
              }}
            >
              <PlusCircle size={16} />
              Lập phiếu chuyển kho
            </Button>
          )}
          {activeTab === 'warehouses' && (
            <Button
              className="bg-blue-600 hover:bg-blue-700 text-white"
              onClick={() => {
                setCreateWhError('');
                setCreateWarehouseOpen(true);
              }}
            >
              <PlusCircle size={16} />
              Thêm kho vật lý
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => {
              if (activeTab === 'inventory') void load();
              if (activeTab === 'transfers') void loadTransfers();
              if (activeTab === 'warehouses') void loadWarehouses();
            }}
            disabled={loading || transfersLoading || warehousesLoading}
          >
            <RefreshCw
              size={16}
              className={loading || transfersLoading || warehousesLoading ? 'animate-spin' : ''}
            />
            Làm mới
          </Button>
        </div>
      </header>

      {/* TAB SELECTOR */}
      <div className="flex border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('inventory')}
          className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition-colors ${
            activeTab === 'inventory'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Boxes size={18} />
          Tồn kho &amp; Phân loại chất lượng
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('transfers')}
          className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition-colors ${
            activeTab === 'transfers'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ArrowRightLeft size={18} />
          Điều chuyển kho (Transfers)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('warehouses')}
          className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition-colors ${
            activeTab === 'warehouses'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <WarehouseIcon size={18} />
          Danh mục kho vật lý ({warehousesList.length})
        </button>
      </div>

      {notice && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900"
        >
          ✅ {notice}
        </p>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: INVENTORY TABLE & QUALITY SEGREGATION                              */}
      {/* ========================================================================= */}
      {activeTab === 'inventory' && (
        <div className="space-y-6">
          {/* Quick filters */}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc mức tồn kho">
            {(
              [
                ['ALL', 'Tất cả SKU'],
                ['LOW', 'Sắp hết hàng (≤ 5)'],
                ['OUT_OF_STOCK', 'Hết hàng (0)'],
                ['QUARANTINE', 'Có hàng cách ly / hư hại'],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                type="button"
                size="sm"
                variant={stockFilter === key ? 'default' : 'outline'}
                onClick={() => {
                  setStockFilter(key);
                  setPage(1);
                }}
              >
                {label}
              </Button>
            ))}
          </div>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSkuSearch(queryInput.trim());
                setPage(1);
              }}
              className="flex flex-wrap items-end gap-3 border-b border-slate-200 p-4 sm:p-5 bg-slate-50/50"
            >
              <label className="relative min-w-52 flex-1">
                <Search
                  size={16}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"
                />
                <span className="sr-only">Tìm SKU hoặc tên sản phẩm</span>
                <Input
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Tìm theo mã SKU hoặc tên sản phẩm…"
                  className="pl-10 bg-white"
                />
              </label>
              {warehouses.length > 0 && (
                <div className="w-56">
                  <Select
                    value={warehouseFilter}
                    onValueChange={(v) => {
                      setWarehouseFilter(v);
                      setPage(1);
                    }}
                  >
                    <SelectTrigger aria-label="Chọn kho hàng" className="bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">🏢 Tất cả kho vật lý</SelectItem>
                      {warehouses.map((w) => (
                        <SelectItem key={w.id} value={w.id}>
                          {w.name} ({w.id})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <Button type="submit" variant="default" className="bg-slate-900 text-white">
                Lọc dữ liệu
              </Button>
            </form>

            {error ? (
              <div role="alert" className="p-8 text-sm text-red-700">
                <p>{error}</p>
                <Button variant="outline" className="mt-3" onClick={() => void load()}>
                  Thử lại
                </Button>
              </div>
            ) : loading ? (
              <p role="status" className="p-8 text-center text-sm text-slate-500">
                Đang tải dữ liệu tồn kho đa kho…
              </p>
            ) : rows.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <Boxes className="mx-auto size-8 text-slate-300" aria-hidden="true" />
                <h2 className="mt-3 text-base font-semibold text-slate-900">
                  Không có bản ghi tồn kho phù hợp
                </h2>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                    <tr>
                      <th className="px-5 py-3.5">SKU &amp; Sản phẩm</th>
                      <th className="px-5 py-3.5">Kho hàng vật lý</th>
                      <th className="px-5 py-3.5 text-right text-emerald-800">
                        Khả dụng (Available)
                      </th>
                      <th className="px-5 py-3.5 text-right text-amber-800">Đang giữ (Reserved)</th>
                      <th className="px-5 py-3.5 text-right text-purple-800">
                        Cách ly (Quarantine)
                      </th>
                      <th className="px-5 py-3.5 text-right text-rose-800">Hư hại (Damaged)</th>
                      <th className="px-5 py-3.5 text-right text-slate-800">Tổng tồn (On Hand)</th>
                      <th className="px-5 py-3.5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr
                        key={`${r.sku}-${r.warehouseId}`}
                        className="hover:bg-slate-50/60 transition-colors"
                      >
                        <td className="px-5 py-4">
                          <p className="font-semibold text-slate-950">{r.productName || r.sku}</p>
                          {r.productName && r.productName !== r.sku && (
                            <p className="mt-0.5 font-mono text-xs text-slate-500">{r.sku}</p>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-xs font-medium text-slate-700">
                            🏢 {r.warehouseName}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                              r.available <= 0
                                ? 'bg-red-50 text-red-700 font-extrabold'
                                : r.available <= 5
                                  ? 'bg-amber-50 text-amber-900'
                                  : 'bg-emerald-50 text-emerald-800'
                            }`}
                          >
                            {r.available}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right text-amber-700 font-medium tabular-nums">
                          {r.reserved}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ${
                              r.quarantineQuantity > 0
                                ? 'bg-purple-100 text-purple-800'
                                : 'text-slate-400'
                            }`}
                          >
                            {r.quarantineQuantity}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ${
                              r.damagedQuantity > 0 ? 'bg-rose-100 text-rose-800' : 'text-slate-400'
                            }`}
                          >
                            {r.damagedQuantity}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right font-bold text-slate-900 tabular-nums">
                          {r.onHand}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <div className="inline-flex gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="text-xs font-semibold"
                              onClick={() => {
                                setAdjustTarget(r);
                                setAdjustType('STOCK_IN');
                                setAdjustQty('1');
                                setAdjustReason('');
                                setAdjustError('');
                              }}
                            >
                              <SlidersHorizontal size={13} />
                              Điều chỉnh
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="text-xs text-purple-700 border-purple-200 hover:bg-purple-50"
                              onClick={() => {
                                setAdjustTarget(r);
                                setAdjustType('QUARANTINE');
                                setAdjustQty('1');
                                setAdjustReason('Cách ly kiểm định chất lượng bao bì');
                                setAdjustError('');
                              }}
                            >
                              <ShieldAlert size={13} />
                              Cách ly/Hỏng
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => void openLedger(r)}
                            >
                              <History size={14} />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <footer className="flex items-center justify-between border-t border-slate-200 px-5 py-3.5 text-sm text-slate-600 bg-slate-50/50">
              <span className="tabular-nums">
                Trang {page} / {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  size="icon"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Trang trước"
                >
                  <ChevronLeft size={16} />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Trang sau"
                >
                  <ChevronRight size={16} />
                </Button>
              </div>
            </footer>
          </section>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: WAREHOUSE TRANSFERS (SRS 3.6.1)                                    */}
      {/* ========================================================================= */}
      {activeTab === 'transfers' && (
        <div className="space-y-6">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 sm:p-5 bg-slate-50/50">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-700">Trạng thái phiếu:</span>
                {(
                  [
                    ['ALL', 'Tất cả'],
                    ['PENDING', 'Chờ xuất (Pending)'],
                    ['IN_TRANSIT', 'Đang chuyển (In Transit)'],
                    ['COMPLETED', 'Đã hoàn thành'],
                    ['CANCELLED', 'Đã hủy'],
                  ] as const
                ).map(([st, label]) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={transferFilterStatus === st ? 'default' : 'outline'}
                    onClick={() => {
                      setTransferFilterStatus(st);
                      setTransferPage(1);
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            {transfersLoading ? (
              <p className="p-8 text-center text-sm text-slate-500">
                Đang tải danh sách phiếu điều chuyển kho…
              </p>
            ) : transfers.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <ArrowRightLeft className="mx-auto size-8 text-slate-300" aria-hidden="true" />
                <h2 className="mt-3 text-base font-semibold text-slate-900">
                  Chưa có phiếu điều chuyển kho nào
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Bấm &quot;Lập phiếu chuyển kho&quot; ở góc trên để tạo yêu cầu điều chuyển hàng
                  hóa giữa các kho.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                    <tr>
                      <th className="px-5 py-3.5">Mã phiếu</th>
                      <th className="px-5 py-3.5">Lộ trình chuyển kho</th>
                      <th className="px-5 py-3.5">Mặt hàng SKU</th>
                      <th className="px-5 py-3.5 text-right">Tổng lượng</th>
                      <th className="px-5 py-3.5">Trạng thái</th>
                      <th className="px-5 py-3.5">Thời gian</th>
                      <th className="px-5 py-3.5 text-right">Hành động</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transfers.map((t) => {
                      const isPending = t.status === 'PENDING';
                      const isInTransit = t.status === 'IN_TRANSIT';
                      const isCompleted = t.status === 'COMPLETED';
                      const isCancelled = t.status === 'CANCELLED';

                      return (
                        <tr key={t.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="px-5 py-4 font-mono font-bold text-blue-700">
                            {t.transferCode}
                          </td>
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-slate-800">
                                {t.fromWarehouseName || t.fromWarehouseCode}
                              </span>
                              <ArrowRightLeft size={14} className="text-slate-400" />
                              <span className="font-semibold text-emerald-800">
                                {t.toWarehouseName || t.toWarehouseCode}
                              </span>
                            </div>
                            {t.reason && (
                              <p className="text-xs text-slate-500 mt-0.5">{t.reason}</p>
                            )}
                          </td>
                          <td className="px-5 py-4">
                            {t.items.map((it, idx) => (
                              <div key={idx} className="text-xs">
                                <span className="font-mono font-bold text-slate-900">
                                  {it.skuCode}
                                </span>
                                : {it.quantity} cái
                              </div>
                            ))}
                          </td>
                          <td className="px-5 py-4 text-right font-bold tabular-nums text-slate-900">
                            {t.totalQuantity}
                          </td>
                          <td className="px-5 py-4">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                isPending
                                  ? 'bg-amber-100 text-amber-800'
                                  : isInTransit
                                    ? 'bg-blue-100 text-blue-800'
                                    : isCompleted
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {isPending && 'Chờ xuất (PENDING)'}
                              {isInTransit && 'Đang chuyển (IN_TRANSIT)'}
                              {isCompleted && 'Hoàn thành (COMPLETED)'}
                              {isCancelled && 'Đã hủy (CANCELLED)'}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-xs text-slate-500">
                            {new Date(t.createdAt).toLocaleDateString('vi-VN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="px-5 py-4 text-right">
                            <div className="inline-flex gap-1.5">
                              {isPending && (
                                <>
                                  <Button
                                    size="sm"
                                    className="bg-blue-600 hover:bg-blue-700 text-white text-xs"
                                    onClick={() => {
                                      setActionTransferTarget(t);
                                      setActionType('dispatch');
                                      setActionNotes('');
                                      setActionError('');
                                    }}
                                  >
                                    <Truck size={13} />
                                    Xuất kho (Dispatch)
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="text-xs text-red-600 hover:bg-red-50"
                                    onClick={() => {
                                      setActionTransferTarget(t);
                                      setActionType('cancel');
                                      setActionNotes('');
                                      setActionError('');
                                    }}
                                  >
                                    Hủy
                                  </Button>
                                </>
                              )}
                              {isInTransit && (
                                <>
                                  <Button
                                    size="sm"
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                                    onClick={() => {
                                      setActionTransferTarget(t);
                                      setActionType('receive');
                                      setActionNotes('');
                                      setActionError('');
                                    }}
                                  >
                                    <CheckCircle2 size={13} />
                                    Nhập kho (Receive)
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="text-xs text-red-600 hover:bg-red-50"
                                    onClick={() => {
                                      setActionTransferTarget(t);
                                      setActionType('cancel');
                                      setActionNotes('');
                                      setActionError('');
                                    }}
                                  >
                                    Hủy &amp; Hoàn kho
                                  </Button>
                                </>
                              )}
                              {isCompleted && (
                                <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                                  <CheckCircle2 size={13} /> Đã nghiệm thu
                                </span>
                              )}
                              {isCancelled && (
                                <span className="text-xs text-slate-400">Đã hủy</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: PHYSICAL WAREHOUSES DIRECTORY (SRS 3.6.1)                          */}
      {/* ========================================================================= */}
      {activeTab === 'warehouses' && (
        <div className="space-y-6">
          {warehousesLoading ? (
            <p className="p-8 text-center text-sm text-slate-500">Đang tải danh mục kho vật lý…</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {warehousesList.map((w) => (
                <div
                  key={w.code}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-mono text-xs font-bold mb-2">
                        {w.code}
                      </span>
                      <h3 className="text-lg font-bold text-slate-900">{w.name}</h3>
                    </div>
                    <span
                      className={`size-3 rounded-full ${
                        w.isActive ? 'bg-emerald-500 ring-4 ring-emerald-100' : 'bg-slate-300'
                      }`}
                      title={w.isActive ? 'Đang hoạt động' : 'Tạm dừng'}
                    />
                  </div>

                  <div className="mt-4 space-y-2 text-sm text-slate-600">
                    <p className="flex items-center gap-2">
                      <span className="text-slate-400">📍 Tỉnh / TP:</span>
                      <strong className="text-slate-800">{w.city || 'Chưa cập nhật'}</strong>
                    </p>
                    <p className="flex items-start gap-2">
                      <span className="text-slate-400">🏢 Địa chỉ:</span>
                      <span className="text-slate-700">{w.address}</span>
                    </p>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>
                      Trạng thái tiếp nhận: {w.isActive ? 'Sẵn sàng nhận hàng' : 'Đang đóng'}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-blue-600 hover:text-blue-800 text-xs"
                      onClick={() => {
                        setWarehouseFilter(w.code);
                        setActiveTab('inventory');
                      }}
                    >
                      Xem tồn kho →
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: ADJUST INVENTORY / QUARANTINE / DAMAGED                          */}
      {/* ========================================================================= */}
      <Dialog
        open={Boolean(adjustTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setAdjustTarget(null);
            setAdjustError('');
          }
        }}
      >
        <DialogContent className="max-w-md sm:max-w-lg">
          <DialogTitle>Điều chỉnh &amp; Phân loại tồn kho SKU</DialogTitle>
          <DialogDescription>
            Cập nhật biến động kho theo quy chuẩn kiểm kê, cách ly hoặc hư hại (SRS 3.6.1).
          </DialogDescription>

          {adjustTarget && (
            <form onSubmit={(e) => void submitAdjust(e)} className="mt-4 space-y-4">
              <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-700 space-y-1.5 border border-slate-200">
                <p>
                  <strong>Sản phẩm:</strong> {adjustTarget.productName}
                </p>
                <p>
                  <strong>Mã SKU:</strong>{' '}
                  <span className="font-mono font-bold text-blue-700">{adjustTarget.sku}</span>
                </p>
                <p>
                  <strong>Kho vật lý:</strong> {adjustTarget.warehouseName} (
                  {adjustTarget.warehouseId})
                </p>
                <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-200 text-center font-bold">
                  <div>
                    <span className="block text-[10px] text-slate-400 uppercase">Khả dụng</span>
                    <span className="text-emerald-700 text-sm">{adjustTarget.available}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400 uppercase">Giữ chỗ</span>
                    <span className="text-amber-700 text-sm">{adjustTarget.reserved}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400 uppercase">Cách ly</span>
                    <span className="text-purple-700 text-sm">
                      {adjustTarget.quarantineQuantity}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400 uppercase">Hư hại</span>
                    <span className="text-rose-700 text-sm">{adjustTarget.damagedQuantity}</span>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Hình thức điều chỉnh / Phân loại
                </label>
                <Select value={adjustType} onValueChange={(v: any) => setAdjustType(v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="STOCK_IN">➕ Nhập thêm hàng vào kho (STOCK_IN)</SelectItem>
                    <SelectItem value="STOCK_OUT">➖ Xuất kho giảm tồn (STOCK_OUT)</SelectItem>
                    <SelectItem value="QUARANTINE">
                      🛡️ Chuyển vào diện cách ly / chờ kiểm định (QUARANTINE)
                    </SelectItem>
                    <SelectItem value="RELEASE_QUARANTINE">
                      ✅ Giải phóng cách ly về sẵn sàng bán (RELEASE)
                    </SelectItem>
                    <SelectItem value="DAMAGE">
                      ⚠️ Đánh dấu hàng hư hại / móp vỡ (DAMAGE)
                    </SelectItem>
                    <SelectItem value="DISPOSE_DAMAGED">
                      🗑️ Tiêu hủy / thanh lý hàng hỏng (DISPOSE)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Số lượng (chiếc / cái)
                </label>
                <Input
                  type="number"
                  min="1"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  placeholder="Nhập số lượng…"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Lý do điều chỉnh (bắt buộc cho sổ kiểm toán)
                </label>
                <Textarea
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Mô tả lý do điều chỉnh, biên bản kiểm kê hoặc số phiếu…"
                  rows={3}
                />
              </div>

              {adjustError && (
                <p role="alert" className="text-xs text-red-600 font-medium">
                  {adjustError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAdjustTarget(null)}
                  disabled={adjustBusy}
                >
                  Đóng
                </Button>
                <Button type="submit" disabled={adjustBusy} className="bg-blue-600 text-white">
                  {adjustBusy ? 'Đang lưu…' : 'Xác nhận điều chỉnh'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 2: CREATE WAREHOUSE TRANSFER (SRS 3.6.1)                            */}
      {/* ========================================================================= */}
      <Dialog open={createTransferOpen} onOpenChange={setCreateTransferOpen}>
        <DialogContent className="max-w-md sm:max-w-lg">
          <DialogTitle>Lập phiếu điều chuyển kho (Warehouse Transfer)</DialogTitle>
          <DialogDescription>
            Khởi tạo lộ trình điều chuyển hàng hóa giữa hai kho vật lý khác nhau (SRS 3.6.1).
          </DialogDescription>

          <form onSubmit={(e) => void handleCreateTransfer(e)} className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Kho xuất hàng (From)
                </label>
                <Select value={newTransferFrom} onValueChange={setNewTransferFrom}>
                  <SelectTrigger>
                    <SelectValue placeholder="Chọn kho xuất…" />
                  </SelectTrigger>
                  <SelectContent>
                    {warehousesList.map((w) => (
                      <SelectItem key={w.code} value={w.code}>
                        {w.name} ({w.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Kho nhập hàng (To)
                </label>
                <Select value={newTransferTo} onValueChange={setNewTransferTo}>
                  <SelectTrigger>
                    <SelectValue placeholder="Chọn kho nhập…" />
                  </SelectTrigger>
                  <SelectContent>
                    {warehousesList.map((w) => (
                      <SelectItem key={w.code} value={w.code} disabled={w.code === newTransferFrom}>
                        {w.name} ({w.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Mã SKU cần chuyển
              </label>
              <Input
                value={newTransferSku}
                onChange={(e) => setNewTransferSku(e.target.value)}
                placeholder="VD: NX-IPHONE-15-BLUE"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Số lượng điều chuyển
              </label>
              <Input
                type="number"
                min="1"
                value={newTransferQty}
                onChange={(e) => setNewTransferQty(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Mục đích / Lý do điều chuyển
              </label>
              <Input
                value={newTransferReason}
                onChange={(e) => setNewTransferReason(e.target.value)}
                placeholder="VD: Cân đối tồn kho chi nhánh miền Bắc"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Ghi chú vận chuyển (Tùy chọn)
              </label>
              <Textarea
                value={newTransferNotes}
                onChange={(e) => setNewTransferNotes(e.target.value)}
                placeholder="Thông tin đơn vị trung chuyển, biển số xe, bưu tá…"
                rows={2}
              />
            </div>

            {createTransferError && (
              <p role="alert" className="text-xs text-red-600 font-medium">
                {createTransferError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateTransferOpen(false)}
                disabled={createTransferBusy}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                disabled={createTransferBusy}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {createTransferBusy ? 'Đang tạo…' : 'Xác nhận lập phiếu'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 3: DISPATCH / RECEIVE / CANCEL TRANSFER ACTION                      */}
      {/* ========================================================================= */}
      <Dialog
        open={Boolean(actionTransferTarget)}
        onOpenChange={(open) => {
          if (!open) setActionTransferTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogTitle>
            {actionType === 'dispatch' && 'Xác nhận xuất kho điều chuyển (Dispatch)'}
            {actionType === 'receive' && 'Xác nhận nghiệm thu nhập kho (Receive)'}
            {actionType === 'cancel' && 'Xác nhận hủy phiếu điều chuyển (Cancel)'}
          </DialogTitle>
          <DialogDescription>
            {actionType === 'dispatch' &&
              'Hàng sẽ được trừ khỏi kho xuất và chuyển sang trạng thái đang vận chuyển (IN_TRANSIT).'}
            {actionType === 'receive' &&
              'Hàng sẽ được cộng chính thức vào kho đích và hoàn tất chu trình điều chuyển (COMPLETED).'}
            {actionType === 'cancel' &&
              'Phiếu sẽ bị hủy. Nếu hàng đã xuất kho, số lượng sẽ tự động hoàn trả lại kho xuất ban đầu.'}
          </DialogDescription>

          {actionTransferTarget && (
            <form onSubmit={(e) => void handleTransferAction(e)} className="mt-4 space-y-4">
              <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-700 space-y-1 border border-slate-200">
                <p>
                  <strong>Mã phiếu:</strong>{' '}
                  <span className="font-mono font-bold text-blue-700">
                    {actionTransferTarget.transferCode}
                  </span>
                </p>
                <p>
                  <strong>Lộ trình:</strong> {actionTransferTarget.fromWarehouseName} →{' '}
                  {actionTransferTarget.toWarehouseName}
                </p>
                <p>
                  <strong>Tổng số lượng:</strong> {actionTransferTarget.totalQuantity} chiếc
                </p>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  {actionType === 'cancel' ? 'Lý do hủy phiếu' : 'Ghi chú nghiệm thu / bưu tá'}
                </label>
                <Textarea
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  placeholder={
                    actionType === 'cancel'
                      ? 'Nhập lý do hủy phiếu điều chuyển…'
                      : 'Ghi chú tình trạng hàng khi bàn giao/nghiệm thu…'
                  }
                  rows={2}
                />
              </div>

              {actionError && (
                <p role="alert" className="text-xs text-red-600 font-medium">
                  {actionError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActionTransferTarget(null)}
                  disabled={actionBusy}
                >
                  Đóng
                </Button>
                <Button
                  type="submit"
                  disabled={actionBusy}
                  className={
                    actionType === 'cancel'
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : actionType === 'receive'
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                  }
                >
                  {actionBusy
                    ? 'Đang xử lý…'
                    : actionType === 'dispatch'
                      ? 'Xác nhận xuất kho'
                      : actionType === 'receive'
                        ? 'Xác nhận nhập kho'
                        : 'Xác nhận hủy phiếu'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 4: CREATE PHYSICAL WAREHOUSE                                        */}
      {/* ========================================================================= */}
      <Dialog open={createWarehouseOpen} onOpenChange={setCreateWarehouseOpen}>
        <DialogContent className="max-w-md">
          <DialogTitle>Thêm kho hàng vật lý mới</DialogTitle>
          <DialogDescription>
            Đăng ký thêm một kho bãi mới vào mạng lưới phân phối của Nexus (SRS 3.6.1).
          </DialogDescription>

          <form onSubmit={(e) => void handleCreateWarehouse(e)} className="mt-4 space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Mã định danh kho (Code)
              </label>
              <Input
                value={newWhCode}
                onChange={(e) => setNewWhCode(e.target.value)}
                placeholder="VD: WH_004"
                className="font-mono uppercase"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Tên kho bãi</label>
              <Input
                value={newWhName}
                onChange={(e) => setNewWhName(e.target.value)}
                placeholder="VD: Kho Cần Thơ - Tây Nam Bộ"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Tỉnh / Thành phố
              </label>
              <Input
                value={newWhCity}
                onChange={(e) => setNewWhCity(e.target.value)}
                placeholder="VD: Cần Thơ"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Địa chỉ chi tiết
              </label>
              <Input
                value={newWhAddress}
                onChange={(e) => setNewWhAddress(e.target.value)}
                placeholder="VD: Khu Công Nghiệp Trà Nóc, Quận Bình Thủy"
              />
            </div>

            {createWhError && (
              <p role="alert" className="text-xs text-red-600 font-medium">
                {createWhError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateWarehouseOpen(false)}
                disabled={createWhBusy}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={createWhBusy} className="bg-blue-600 text-white">
                {createWhBusy ? 'Đang tạo…' : 'Lưu kho mới'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 5: AUDIT LEDGER (SỔ CÁI BIẾN ĐỘNG KHO BẤT BIẾN)                     */}
      {/* ========================================================================= */}
      <Dialog
        open={Boolean(ledgerTarget)}
        onOpenChange={(open) => {
          if (!open) setLedgerTarget(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogTitle>Sổ cái biến động kho (Audit Ledger)</DialogTitle>
          <DialogDescription>
            Lịch sử biến động số lượng bất biến (Append-Only) của SKU{' '}
            <span className="font-mono font-bold text-slate-900">{ledgerTarget?.sku}</span> tại{' '}
            {ledgerTarget?.warehouseName}.
          </DialogDescription>

          <div className="mt-4 max-h-96 overflow-y-auto">
            {ledgerLoading ? (
              <p className="p-6 text-center text-sm text-slate-500">Đang tải sổ kho…</p>
            ) : ledgerRows.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">
                Chưa có bản ghi biến động nào.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-600">
                  <tr>
                    <th className="p-2.5">Thời gian</th>
                    <th className="p-2.5">Loại biến động</th>
                    <th className="p-2.5 text-right">Thay đổi</th>
                    <th className="p-2.5">Lý do</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerRows.map((e) => (
                    <tr key={e.id}>
                      <td className="p-2.5 text-slate-500 font-mono">
                        {new Date(e.createdAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="p-2.5 font-bold">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] ${
                            e.adjustmentType.includes('IN')
                              ? 'bg-emerald-100 text-emerald-800'
                              : e.adjustmentType.includes('OUT')
                                ? 'bg-amber-100 text-amber-800'
                                : e.adjustmentType.includes('DAMAGE')
                                  ? 'bg-rose-100 text-rose-800'
                                  : e.adjustmentType.includes('QUARANTINE')
                                    ? 'bg-purple-100 text-purple-800'
                                    : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {e.adjustmentType}
                        </span>
                      </td>
                      <td
                        className={`p-2.5 text-right font-bold tabular-nums ${
                          e.delta > 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {e.delta > 0 ? `+${e.delta}` : e.delta}
                      </td>
                      <td className="p-2.5 text-slate-700">{e.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
