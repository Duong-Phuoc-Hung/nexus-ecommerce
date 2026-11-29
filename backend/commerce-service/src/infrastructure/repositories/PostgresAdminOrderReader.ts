import { Order, OrderProps, OrderStatus } from '../../domain/entities/Order';
import { OrderSearchCriteria, OrderSearchPage } from '../../domain/repositories/IOrderRepository';
import { Prisma, PrismaClient } from '../database/generated/client';
import {
  AnalyticsGranularity,
  buildPeriodBuckets,
  computeGrowthPercent,
  formatVnDate,
  getOrderPeriodKey,
} from '../../application/admin/datePeriodHelper';

const PENDING_PROCESSING_STATUSES = new Set(['PENDING', 'PENDING_PAYMENT', 'PAID', 'PROCESSING']);
const REVENUE_STATUSES = ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'COMPLETED'];
const REVENUE_STATUS_SET = new Set(REVENUE_STATUSES);
const COMPLETED_STATUS_SET = new Set(['DELIVERED', 'COMPLETED']);
const CANCELLED_REFUNDED_STATUS_SET = new Set(['CANCELLED', 'REFUNDED']);

type ItemRow = {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: string;
  totalPrice: string;
};

type OrderRow = {
  id: string;
  order_code: string;
  buyer_id: string;
  buyer_name: string | null;
  buyer_email: string | null;
  seller_id: string;
  seller_name: string | null;
  total_amount: Prisma.Decimal;
  shipping_fee: Prisma.Decimal;
  discount_amount: Prisma.Decimal;
  shipping_address: unknown;
  tracking_code: string | null;
  status: OrderStatus;
  created_at: Date;
  updated_at: Date;
  timeline: Array<{ status: string; title: string; timestamp?: string; note?: string }> | null;
  items: ItemRow[];
};

const orderWithItems = Prisma.sql`
  SELECT o.id, o.order_code, o.buyer_id, o.buyer_name, o.buyer_email, o.seller_id, o.seller_name,
         o.total_amount, o.shipping_fee, o.discount_amount, o.shipping_address, o.tracking_code,
         o.status, o.created_at, o.updated_at, o.timeline,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object(
             'productId', i.product_id::text, 'productName', i.product_title,
             'quantity', i.quantity, 'unitPrice', i.unit_price::text, 'totalPrice', i.subtotal::text
           ) ORDER BY i.id)
           FROM commerce_order_items i WHERE i.order_id = o.id
         ), '[]'::jsonb) AS items
  FROM commerce_orders o
`;

// Admin reads follow the database migrations independently of the shared order writer.
export class PostgresAdminOrderReader {
  constructor(private readonly prisma: PrismaClient) {}

  public async findById(id: string): Promise<Order | null> {
    const key = id.replace(/^[#]/, '').trim();
    const rows = await this.prisma.$queryRaw<OrderRow[]>`
      ${orderWithItems} WHERE o.id = ${key} OR o.order_code = ${key}
      ORDER BY (o.id = ${key}) DESC LIMIT 1
    `;
    return rows.length ? this.toOrder(rows[0]) : null;
  }

  public async search(criteria: OrderSearchCriteria): Promise<OrderSearchPage> {
    const conditions = [Prisma.sql`TRUE`];
    if (criteria.sellerId) conditions.push(Prisma.sql`o.seller_id = ${criteria.sellerId}`);
    if (criteria.buyerId) conditions.push(Prisma.sql`o.buyer_id = ${criteria.buyerId}`);
    if (criteria.status) conditions.push(Prisma.sql`upper(o.status) = ${criteria.status}`);
    if (criteria.q) {
      const normalizedQ = criteria.q.replace(/^[#]/, '').trim();
      if (normalizedQ) {
        const q = `%${normalizedQ.replace(/[\\%_]/g, '\\$&')}%`;
        conditions.push(Prisma.sql`(
          o.id ILIKE ${q} OR o.order_code ILIKE ${q} OR o.buyer_id ILIKE ${q}
          OR o.buyer_name ILIKE ${q} OR o.buyer_email ILIKE ${q} OR o.seller_id ILIKE ${q}
          OR o.seller_name ILIKE ${q} OR o.tracking_code ILIKE ${q}
          OR o.shipping_address::text ILIKE ${q}
          OR EXISTS (
            SELECT 1 FROM commerce_order_items i WHERE i.order_id = o.id
            AND (i.product_title ILIKE ${q} OR i.product_id::text ILIKE ${q})
          )
        )`);
      }
    }

    const where = Prisma.join(conditions, ' AND ');
    const sort = {
      createdAt: Prisma.sql`o.created_at`,
      totalAmount: Prisma.sql`o.total_amount`,
      status: Prisma.sql`o.status`,
    }[criteria.sortBy ?? 'createdAt'];
    const direction = criteria.sortOrder === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const { page = 1, limit = 10 } = criteria;
    const [counts, rows] = await this.prisma.$transaction(
      [
        this.prisma.$queryRaw<Array<{ total: bigint }>>`
        SELECT count(*) AS total FROM commerce_orders o WHERE ${where}
      `,
        this.prisma.$queryRaw<OrderRow[]>`
        ${orderWithItems} WHERE ${where} ORDER BY ${sort} ${direction}, o.id ASC
        LIMIT ${limit} OFFSET ${BigInt(page - 1) * BigInt(limit)}
      `,
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    const total = Number(counts[0].total);
    return {
      orders: rows.map((row) => this.toOrder(row)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  public async getDashboardOrderMetrics(sellerId?: string): Promise<{
    pendingProcessing: number;
    refundPending: number;
    todayCount: number;
    todayRevenue: number;
    monthRevenue: number;
    totalOrders: number;
    totalNetRevenue: number;
    cancelRefundRate: number;
  }> {
    const todayVn = formatVnDate(new Date());
    const todayStart = new Date(`${todayVn}T00:00:00.000+07:00`);
    const monthStart = new Date(`${todayVn.slice(0, 7)}-01T00:00:00.000+07:00`);
    const baseWhere = sellerId ? { sellerId } : {};

    const [allStatusGroups, todayStatusGroups, monthAgg, paidOrdersWithTimeline] =
      await Promise.all([
        this.prisma.order.groupBy({
          by: ['status'],
          where: baseWhere,
          _count: { _all: true },
          _sum: { totalAmount: true },
        }),
        this.prisma.order.groupBy({
          by: ['status'],
          where: { ...baseWhere, createdAt: { gte: todayStart } },
          _count: { _all: true },
          _sum: { totalAmount: true },
        }),
        this.prisma.order.aggregate({
          where: {
            ...baseWhere,
            createdAt: { gte: monthStart },
            status: { in: REVENUE_STATUSES },
          },
          _sum: { totalAmount: true },
        }),
        this.prisma.order.findMany({
          where: { ...baseWhere, status: 'PAID' },
          select: { timeline: true },
        }),
      ]);

    let pendingProcessing = 0;
    let refundPending = 0;
    let totalOrders = 0;
    let cancelledOrRefunded = 0;
    let grossRevenue = 0;
    let refundedAmount = 0;

    for (const g of allStatusGroups) {
      const status = String(g.status || '').toUpperCase();
      const count = Number(g._count._all || 0);
      const amount = Number(g._sum.totalAmount || 0);
      totalOrders += count;
      if (PENDING_PROCESSING_STATUSES.has(status)) pendingProcessing += count;
      if (status === 'REFUND_PENDING' || status === 'DISPUTED') refundPending += count;
      if (CANCELLED_REFUNDED_STATUS_SET.has(status)) cancelledOrRefunded += count;
      if (REVENUE_STATUS_SET.has(status)) grossRevenue += amount;
      if (status === 'REFUNDED') refundedAmount += amount;
    }

    for (const row of paidOrdersWithTimeline) {
      if (
        JSON.stringify(row.timeline || '')
          .toUpperCase()
          .includes('REFUND_REQUESTED')
      ) {
        refundPending += 1;
      }
    }

    let todayCount = 0;
    let todayRevenue = 0;
    for (const g of todayStatusGroups) {
      const status = String(g.status || '').toUpperCase();
      todayCount += Number(g._count._all || 0);
      if (REVENUE_STATUS_SET.has(status)) {
        todayRevenue += Number(g._sum.totalAmount || 0);
      }
    }

    return {
      pendingProcessing,
      refundPending,
      todayCount,
      todayRevenue,
      monthRevenue: Number(monthAgg._sum.totalAmount || 0),
      totalOrders,
      totalNetRevenue: Math.max(0, grossRevenue - refundedAmount),
      cancelRefundRate:
        totalOrders > 0 ? Math.round((cancelledOrRefunded / totalOrders) * 10000) / 100 : 0,
    };
  }

  private async querySummaryWindow(
    from: Date,
    to: Date,
    sellerId?: string,
  ): Promise<{
    summary: {
      netRevenue: number;
      grossRevenue: number;
      refundedAmount: number;
      totalOrders: number;
      completedOrders: number;
      cancelledOrders: number;
      refundedOrders: number;
      cancelRefundRate: number;
    };
    statusBreakdown: Array<{
      status: string;
      count: number;
      totalAmount: number;
    }>;
  }> {
    const groups = await this.prisma.order.groupBy({
      by: ['status'],
      where: {
        createdAt: { gte: from, lte: to },
        ...(sellerId ? { sellerId } : {}),
      },
      _count: { _all: true },
      _sum: { totalAmount: true },
    });

    const statusMap = new Map<string, { status: string; count: number; totalAmount: number }>();
    let totalOrders = 0;
    let completedOrders = 0;
    let cancelledOrders = 0;
    let refundedOrders = 0;
    let grossRevenue = 0;
    let refundedAmount = 0;

    for (const g of groups) {
      const status = String(g.status || '').toUpperCase();
      const count = Number(g._count._all || 0);
      const amount = Number(g._sum.totalAmount || 0);

      totalOrders += count;
      if (COMPLETED_STATUS_SET.has(status)) completedOrders += count;
      if (status === 'CANCELLED') cancelledOrders += count;
      if (status === 'REFUNDED') {
        refundedOrders += count;
        refundedAmount += amount;
      }
      if (REVENUE_STATUS_SET.has(status)) grossRevenue += amount;

      const existing = statusMap.get(status);
      if (existing) {
        existing.count += count;
        existing.totalAmount += amount;
      } else {
        statusMap.set(status, { status, count, totalAmount: amount });
      }
    }

    const netRevenue = Math.max(0, grossRevenue - refundedAmount);
    const cancelRefundRate =
      totalOrders > 0
        ? Math.round(((cancelledOrders + refundedOrders) / totalOrders) * 10000) / 100
        : 0;

    const statusBreakdown = Array.from(statusMap.values()).sort(
      (a, b) => b.count - a.count || a.status.localeCompare(b.status),
    );

    return {
      summary: {
        netRevenue,
        grossRevenue,
        refundedAmount,
        totalOrders,
        completedOrders,
        cancelledOrders,
        refundedOrders,
        cancelRefundRate,
      },
      statusBreakdown,
    };
  }

  public async getReports(params: {
    from: Date;
    to: Date;
    granularity: AnalyticsGranularity;
    fromStr?: string;
    toStr?: string;
    sellerId?: string;
  }): Promise<{
    summary: {
      netRevenue: number;
      grossRevenue: number;
      refundedAmount: number;
      totalOrders: number;
      completedOrders: number;
      cancelledOrders: number;
      refundedOrders: number;
      cancelRefundRate: number;
      completedAuctions: number;
    };
    growth: {
      previousFrom: string;
      previousTo: string;
      previousNetRevenue: number;
      previousTotalOrders: number;
      previousCancelRefundRate: number;
      revenueGrowthPercent: number;
      ordersGrowthPercent: number;
    };
    statusBreakdown: Array<{
      status: string;
      count: number;
      totalAmount: number;
    }>;
    rows: Array<{
      period: string;
      orders: number;
      completedOrders: number;
      cancelledOrRefunded: number;
      revenue: number;
      refundedAmount: number;
      netRevenue: number;
      cancelRefundRate: number;
      completedAuctions: number;
    }>;
  }> {
    const { from, to, granularity, sellerId } = params;

    const spanMs = Math.max(1, to.getTime() - from.getTime());
    const prevTo = new Date(from.getTime() - 1);
    const prevFrom = new Date(prevTo.getTime() - spanMs);

    const [currentWindow, previousWindow, ordersInRange] = await Promise.all([
      this.querySummaryWindow(from, to, sellerId),
      this.querySummaryWindow(prevFrom, prevTo, sellerId),
      this.prisma.order.findMany({
        where: {
          createdAt: { gte: from, lte: to },
          ...(sellerId ? { sellerId } : {}),
        },
        select: {
          status: true,
          totalAmount: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const currentSummary = currentWindow.summary;
    const previousSummary = previousWindow.summary;

    const rowMap = new Map<
      string,
      {
        period: string;
        orders: number;
        completedOrders: number;
        cancelledOrRefunded: number;
        revenue: number;
        refundedAmount: number;
        netRevenue: number;
        cancelRefundRate: number;
        completedAuctions: number;
      }
    >();

    for (const ord of ordersInRange) {
      const period = getOrderPeriodKey(new Date(ord.createdAt), granularity);
      const status = String(ord.status || '').toUpperCase();
      const amount = Number(ord.totalAmount || 0);

      const cur = rowMap.get(period) || {
        period,
        orders: 0,
        completedOrders: 0,
        cancelledOrRefunded: 0,
        revenue: 0,
        refundedAmount: 0,
        netRevenue: 0,
        cancelRefundRate: 0,
        completedAuctions: 0,
      };

      cur.orders += 1;
      if (COMPLETED_STATUS_SET.has(status)) cur.completedOrders += 1;
      if (CANCELLED_REFUNDED_STATUS_SET.has(status)) cur.cancelledOrRefunded += 1;
      if (REVENUE_STATUS_SET.has(status)) cur.revenue += amount;
      if (status === 'REFUNDED') cur.refundedAmount += amount;
      cur.netRevenue = Math.max(0, cur.revenue - cur.refundedAmount);
      cur.cancelRefundRate =
        cur.orders > 0 ? Math.round((cur.cancelledOrRefunded / cur.orders) * 10000) / 100 : 0;

      rowMap.set(period, cur);
    }

    const fromStr = params.fromStr || formatVnDate(from);
    const toStr = params.toStr || formatVnDate(to);
    const buckets = buildPeriodBuckets(fromStr, toStr, granularity);
    const rows =
      buckets.length > 0
        ? buckets.map(
            (period) =>
              rowMap.get(period) || {
                period,
                orders: 0,
                completedOrders: 0,
                cancelledOrRefunded: 0,
                revenue: 0,
                refundedAmount: 0,
                netRevenue: 0,
                cancelRefundRate: 0,
                completedAuctions: 0,
              },
          )
        : Array.from(rowMap.values());

    return {
      summary: {
        ...currentSummary,
        completedAuctions: 0,
      },
      growth: {
        previousFrom: formatVnDate(prevFrom),
        previousTo: formatVnDate(prevTo),
        previousNetRevenue: previousSummary.netRevenue,
        previousTotalOrders: previousSummary.totalOrders,
        previousCancelRefundRate: previousSummary.cancelRefundRate,
        revenueGrowthPercent: computeGrowthPercent(
          currentSummary.netRevenue,
          previousSummary.netRevenue,
        ),
        ordersGrowthPercent: computeGrowthPercent(
          currentSummary.totalOrders,
          previousSummary.totalOrders,
        ),
      },
      statusBreakdown: currentWindow.statusBreakdown,
      rows,
    };
  }

  private toOrder(row: OrderRow): Order {
    const rawAddress =
      typeof row.shipping_address === 'string'
        ? JSON.parse(row.shipping_address)
        : row.shipping_address;
    const address = rawAddress as
      | (OrderProps['shippingAddress'] & {
          name?: string;
          recipientName?: string;
          email?: string;
        })
      | null;
    return new Order({
      id: row.order_code || row.id,
      buyerId: row.buyer_id,
      buyerName: row.buyer_name || address?.fullName || address?.name || address?.recipientName,
      buyerEmail: row.buyer_email || address?.email,
      sellerId: row.seller_id,
      sellerName: row.seller_name ?? undefined,
      shippingAddress: address ?? undefined,
      items: row.items.map((item) => ({
        ...item,
        unitPrice: Number(item.unitPrice),
        totalPrice: Number(item.totalPrice),
      })),
      totalAmount: Number(row.total_amount),
      shippingFee: Number(row.shipping_fee),
      discountAmount: Number(row.discount_amount),
      trackingCode: row.tracking_code ?? undefined,
      status: row.status,
      timeline:
        Array.isArray(row.timeline) && row.timeline.length > 0
          ? row.timeline.map((event) => ({
              ...event,
              timestamp: event.timestamp ? new Date(event.timestamp) : row.updated_at,
            }))
          : [
              {
                status: row.status || 'CREATED',
                title:
                  row.status === 'PROCESSING'
                    ? 'Đơn hàng được tạo thành công · Đang xử lý'
                    : 'Đơn hàng được tạo thành công',
                timestamp: row.created_at,
                note: 'Khởi tạo đơn hàng trên sàn thương mại điện tử Nexus',
              },
            ],
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }
}
