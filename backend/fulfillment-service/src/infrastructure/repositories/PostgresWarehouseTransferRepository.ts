import { PrismaClient } from '../database/generated/client';
import { PrismaClientWrapper } from '../database/PrismaClient';
import {
  WarehouseTransfer,
  WarehouseTransferStatus,
} from '../../domain/entities/WarehouseTransfer';
import {
  IWarehouseTransferRepository,
  WarehouseTransferSearchCriteria,
  WarehouseTransferSearchPage,
} from '../../domain/repositories/IWarehouseTransferRepository';

export class PostgresWarehouseTransferRepository implements IWarehouseTransferRepository {
  private _prisma?: PrismaClient;

  constructor(prisma?: PrismaClient) {
    if (prisma) {
      this._prisma = prisma;
    }
  }

  private get prisma(): PrismaClient {
    if (!this._prisma) {
      this._prisma = PrismaClientWrapper.getInstance();
    }
    return this._prisma;
  }

  public async create(transfer: WarehouseTransfer): Promise<WarehouseTransfer> {
    const fromWh = await this.prisma.warehouse.findUnique({
      where: { code: transfer.fromWarehouseCode },
    });
    const toWh = await this.prisma.warehouse.findUnique({
      where: { code: transfer.toWarehouseCode },
    });

    if (!fromWh) {
      throw new Error(`Kho xuất "${transfer.fromWarehouseCode}" không tồn tại trong hệ thống.`);
    }
    if (!toWh) {
      throw new Error(`Kho nhập "${transfer.toWarehouseCode}" không tồn tại trong hệ thống.`);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.warehouseTransfer.create({
        data: {
          id: transfer.id,
          transferCode: transfer.transferCode,
          fromWarehouseId: fromWh.id,
          toWarehouseId: toWh.id,
          status: transfer.status,
          reason: transfer.reason,
          notes: transfer.notes,
          createdById: transfer.createdById,
          dispatchedAt: transfer.dispatchedAt,
          completedAt: transfer.completedAt,
          createdAt: transfer.createdAt,
          updatedAt: transfer.updatedAt,
          items: {
            create: transfer.items.map((it) => ({
              skuCode: it.skuCode,
              productName: it.productName,
              quantity: it.quantity,
              notes: it.notes,
            })),
          },
        },
      });
    });

    return transfer;
  }

  public async findById(id: string): Promise<WarehouseTransfer | null> {
    const row = await this.prisma.warehouseTransfer.findUnique({
      where: { id },
      include: {
        fromWarehouse: true,
        toWarehouse: true,
        items: true,
      },
    });

    if (!row) return null;
    return this.mapToDomain(row);
  }

  public async findByCode(transferCode: string): Promise<WarehouseTransfer | null> {
    const row = await this.prisma.warehouseTransfer.findUnique({
      where: { transferCode: transferCode.trim().toUpperCase() },
      include: {
        fromWarehouse: true,
        toWarehouse: true,
        items: true,
      },
    });

    if (!row) return null;
    return this.mapToDomain(row);
  }

  public async search(
    criteria: WarehouseTransferSearchCriteria,
  ): Promise<WarehouseTransferSearchPage> {
    const page = Math.max(1, criteria.page || 1);
    const limit = Math.max(1, Math.min(100, criteria.limit || 10));
    const skip = (page - 1) * limit;

    const where: any = {};

    if (
      criteria.warehouseCode &&
      criteria.warehouseCode.trim() &&
      criteria.warehouseCode !== 'ALL'
    ) {
      const code = criteria.warehouseCode.trim().toUpperCase();
      where.OR = [{ fromWarehouse: { code } }, { toWarehouse: { code } }];
    }

    if (criteria.status && criteria.status.trim() && criteria.status !== 'ALL') {
      where.status = criteria.status.trim().toUpperCase();
    }

    const [total, rows] = await Promise.all([
      this.prisma.warehouseTransfer.count({ where }),
      this.prisma.warehouseTransfer.findMany({
        where,
        include: {
          fromWarehouse: true,
          toWarehouse: true,
          items: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    const items = rows.map((r) => this.mapToDomain(r));
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      items,
      total,
      page,
      limit,
      totalPages,
    };
  }

  public async save(transfer: WarehouseTransfer): Promise<void> {
    await this.prisma.warehouseTransfer.update({
      where: { id: transfer.id },
      data: {
        status: transfer.status,
        notes: transfer.notes,
        dispatchedAt: transfer.dispatchedAt,
        completedAt: transfer.completedAt,
        updatedAt: transfer.updatedAt,
      },
    });
  }

  private mapToDomain(row: any): WarehouseTransfer {
    return new WarehouseTransfer({
      id: row.id,
      transferCode: row.transferCode,
      fromWarehouseCode: row.fromWarehouse?.code || 'UNKNOWN',
      fromWarehouseName: row.fromWarehouse?.name || row.fromWarehouse?.code,
      toWarehouseCode: row.toWarehouse?.code || 'UNKNOWN',
      toWarehouseName: row.toWarehouse?.name || row.toWarehouse?.code,
      status: (row.status as WarehouseTransferStatus) || 'PENDING',
      items: (row.items || []).map((it: any) => ({
        id: String(it.id),
        transferId: it.transferId,
        skuCode: it.skuCode,
        productName: it.productName,
        quantity: it.quantity,
        notes: it.notes,
      })),
      reason: row.reason,
      notes: row.notes,
      createdById: row.createdById,
      dispatchedAt: row.dispatchedAt,
      completedAt: row.completedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
