export type WarehouseTransferStatus = 'PENDING' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELLED';

export interface WarehouseTransferItemProps {
  id?: string;
  transferId?: string;
  skuCode: string;
  productName?: string;
  quantity: number;
  notes?: string;
}

export interface WarehouseTransferProps {
  id: string;
  transferCode: string;
  fromWarehouseCode: string;
  fromWarehouseName?: string;
  toWarehouseCode: string;
  toWarehouseName?: string;
  status?: WarehouseTransferStatus;
  items: WarehouseTransferItemProps[];
  reason?: string;
  notes?: string;
  createdById?: string;
  dispatchedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * Domain Entity: WarehouseTransfer
 * Quản lý quy trình điều chuyển hàng hóa giữa các kho vật lý (SRS 3.6.1).
 * Tuân thủ quy tắc bất biến, kiểm tra số lượng và bảo toàn trạng thái.
 */
export class WarehouseTransfer {
  private readonly _id: string;
  private readonly _transferCode: string;
  private readonly _fromWarehouseCode: string;
  private _fromWarehouseName: string;
  private readonly _toWarehouseCode: string;
  private _toWarehouseName: string;
  private _status: WarehouseTransferStatus;
  private _items: WarehouseTransferItemProps[];
  private _reason?: string;
  private _notes?: string;
  private _createdById?: string;
  private _dispatchedAt?: Date;
  private _completedAt?: Date;
  private _cancelledAt?: Date;
  private readonly _createdAt: Date;
  private _updatedAt: Date;

  constructor(props: WarehouseTransferProps) {
    if (!props.fromWarehouseCode || !props.toWarehouseCode) {
      throw new Error(
        'Kho xuất (fromWarehouseCode) và kho nhập (toWarehouseCode) không được để trống.',
      );
    }
    if (
      props.fromWarehouseCode.trim().toUpperCase() === props.toWarehouseCode.trim().toUpperCase()
    ) {
      throw new Error('Kho xuất và kho nhập không được trùng nhau.');
    }
    if (!props.items || props.items.length === 0) {
      throw new Error('Phiếu điều chuyển phải có ít nhất 1 mặt hàng (SKU).');
    }

    for (const item of props.items) {
      if (!item.skuCode || !item.skuCode.trim()) {
        throw new Error('Mã SKU trong danh sách chuyển không được để trống.');
      }
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new Error(
          `Số lượng chuyển cho SKU "${item.skuCode}" phải là số nguyên dương lớn hơn 0.`,
        );
      }
    }

    this._id = props.id;
    this._transferCode = props.transferCode;
    this._fromWarehouseCode = props.fromWarehouseCode.trim().toUpperCase();
    this._fromWarehouseName = props.fromWarehouseName || this._fromWarehouseCode;
    this._toWarehouseCode = props.toWarehouseCode.trim().toUpperCase();
    this._toWarehouseName = props.toWarehouseName || this._toWarehouseCode;
    this._status = props.status || 'PENDING';
    this._items = props.items.map((it) => ({
      ...it,
      skuCode: it.skuCode.trim().toUpperCase(),
    }));
    this._reason = props.reason?.trim();
    this._notes = props.notes?.trim();
    this._createdById = props.createdById;
    this._dispatchedAt = props.dispatchedAt;
    this._completedAt = props.completedAt;
    this._cancelledAt = props.cancelledAt;
    this._createdAt = props.createdAt || new Date();
    this._updatedAt = props.updatedAt || new Date();
  }

  public get id(): string {
    return this._id;
  }

  public get transferCode(): string {
    return this._transferCode;
  }

  public get fromWarehouseCode(): string {
    return this._fromWarehouseCode;
  }

  public get fromWarehouseName(): string {
    return this._fromWarehouseName;
  }

  public get toWarehouseCode(): string {
    return this._toWarehouseCode;
  }

  public get toWarehouseName(): string {
    return this._toWarehouseName;
  }

  public get status(): WarehouseTransferStatus {
    return this._status;
  }

  public get items(): WarehouseTransferItemProps[] {
    return [...this._items];
  }

  public get reason(): string | undefined {
    return this._reason;
  }

  public get notes(): string | undefined {
    return this._notes;
  }

  public get createdById(): string | undefined {
    return this._createdById;
  }

  public get dispatchedAt(): Date | undefined {
    return this._dispatchedAt;
  }

  public get completedAt(): Date | undefined {
    return this._completedAt;
  }

  public get cancelledAt(): Date | undefined {
    return this._cancelledAt;
  }

  public get createdAt(): Date {
    return this._createdAt;
  }

  public get updatedAt(): Date {
    return this._updatedAt;
  }

  /**
   * Bắt đầu điều chuyển (Xuất kho đi giao): PENDING -> IN_TRANSIT
   */
  public dispatch(): void {
    if (this._status !== 'PENDING') {
      throw new Error(
        `Không thể xuất kho điều chuyển phiếu ở trạng thái "${this._status}". Chỉ cho phép xuất phiếu "PENDING".`,
      );
    }
    this._status = 'IN_TRANSIT';
    this._dispatchedAt = new Date();
    this._updatedAt = new Date();
  }

  /**
   * Nghiệm thu nhập kho đích: IN_TRANSIT -> COMPLETED
   */
  public receive(): void {
    if (this._status !== 'IN_TRANSIT') {
      throw new Error(
        `Không thể nghiệm thu nhập kho phiếu ở trạng thái "${this._status}". Chỉ cho phép nhập phiếu "IN_TRANSIT".`,
      );
    }
    this._status = 'COMPLETED';
    this._completedAt = new Date();
    this._updatedAt = new Date();
  }

  /**
   * Hủy phiếu điều chuyển: PENDING | IN_TRANSIT -> CANCELLED
   */
  public cancel(cancelReason?: string): void {
    if (this._status === 'COMPLETED') {
      throw new Error('Không thể hủy phiếu điều chuyển đã hoàn thành (COMPLETED).');
    }
    if (this._status === 'CANCELLED') {
      throw new Error('Phiếu điều chuyển này đã bị hủy trước đó.');
    }
    this._status = 'CANCELLED';
    if (cancelReason && cancelReason.trim()) {
      this._notes = this._notes
        ? `${this._notes} | Lý do hủy: ${cancelReason.trim()}`
        : `Lý do hủy: ${cancelReason.trim()}`;
    }
    this._cancelledAt = new Date();
    this._updatedAt = new Date();
  }

  public toResponseDto() {
    return {
      id: this._id,
      transferCode: this._transferCode,
      fromWarehouseCode: this._fromWarehouseCode,
      fromWarehouseName: this._fromWarehouseName,
      toWarehouseCode: this._toWarehouseCode,
      toWarehouseName: this._toWarehouseName,
      status: this._status,
      items: this._items,
      totalQuantity: this._items.reduce((sum, it) => sum + it.quantity, 0),
      reason: this._reason,
      notes: this._notes,
      createdById: this._createdById,
      dispatchedAt: this._dispatchedAt,
      completedAt: this._completedAt,
      cancelledAt: this._cancelledAt,
      createdAt: this._createdAt,
      updatedAt: this._updatedAt,
    };
  }
}
