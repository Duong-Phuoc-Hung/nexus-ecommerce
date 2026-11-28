import { Pool } from 'pg';
import { Prisma, PrismaClient } from '../database/generated/client';
import { PrismaClientWrapper } from '../database/PrismaClient';
import {
  SupportCase,
  SupportCasePriority,
  SupportCaseStatus,
} from '../../domain/entities/SupportCase';
import {
  ISupportCaseRepository,
  SlaAnalyticsParams,
  SlaAnalyticsResult,
  SupportCaseSearchCriteria,
  SupportCaseSearchPage,
} from '../../domain/repositories/ISupportCaseRepository';
import { loadSeedSupportCases } from '../seeds/fulfillmentSeedLoader';
import { buildSlaPeriodBuckets } from '../../application/analytics/slaPeriodHelper';

export class PostgresSupportCaseRepository implements ISupportCaseRepository {
  private isInitialized = false;
  private _prisma?: PrismaClient;

  constructor(prismaOrPool?: PrismaClient | Pool) {
    if (prismaOrPool && 'supportCase' in prismaOrPool) {
      this._prisma = prismaOrPool as PrismaClient;
    }
  }

  private get prisma(): PrismaClient {
    if (!this._prisma) {
      this._prisma = PrismaClientWrapper.getInstance();
    }
    return this._prisma;
  }

  /**
   * Nạp 3 ticket mẫu nếu bảng rỗng.
   */
  public async seedIfEmpty(): Promise<void> {
    if (this.isInitialized) return;
    this.isInitialized = true;

    try {
      const count = await this.prisma.supportCase.count();
      if (count === 0) {
        await this.seedInitialCases();
      }
    } catch (err) {
      console.warn('[PostgresSupportCaseRepository] Seed check warning:', (err as Error).message);
    }
  }

  public async findById(id: string): Promise<SupportCase | null> {
    const rawClean = id.trim();
    const cleanId = rawClean.replace(/^[#]/, '').trim();

    const row = await this.prisma.supportCase.findFirst({
      where: {
        OR: [
          { id: { equals: cleanId, mode: 'insensitive' } },
          { id: { equals: rawClean, mode: 'insensitive' } },
        ],
      },
    });

    if (!row) {
      return null;
    }

    return this.mapToDomain(row);
  }

  public async findAllByOrderId(orderIds: string | string[]): Promise<SupportCase[]> {
    const candidates = (Array.isArray(orderIds) ? orderIds : [orderIds])
      .map((v) => String(v || '').trim())
      .filter(Boolean);
    if (candidates.length === 0) return [];

    const orClauses = candidates.flatMap((cleanId) => [
      { orderId: { equals: cleanId, mode: 'insensitive' as const } },
      { orderCode: { equals: cleanId, mode: 'insensitive' as const } },
    ]);

    const rows = await this.prisma.supportCase.findMany({
      where: { OR: orClauses },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((r) => this.mapToDomain(r));
  }

  public async findByOrderId(orderId: string): Promise<SupportCase | null> {
    const cleanId = orderId.replace(/^[#]/, '').trim();
    const list = await this.findAllByOrderId(cleanId);
    return list[0] || null;
  }

  public async search(criteria: SupportCaseSearchCriteria): Promise<SupportCaseSearchPage> {
    const where: any = {};

    // 1. Lọc theo userId
    if (criteria.userId && criteria.userId.trim().length > 0) {
      where.userId = {
        equals: criteria.userId.trim(),
        mode: 'insensitive',
      };
    }

    // 1.1 Lọc theo orderId
    if (criteria.orderId && criteria.orderId.trim().length > 0) {
      where.orderId = {
        equals: criteria.orderId.trim(),
        mode: 'insensitive',
      };
    }

    // 2. Lọc theo status
    if (criteria.status && criteria.status.trim().length > 0) {
      where.status = {
        equals: criteria.status.trim(),
        mode: 'insensitive',
      };
    }

    // 3. Lọc theo priority
    if (criteria.priority && criteria.priority.trim().length > 0) {
      where.priority = {
        equals: criteria.priority.trim(),
        mode: 'insensitive',
      };
    }

    // 4. Lọc theo từ khóa tìm kiếm (query)
    if (criteria.query && criteria.query.trim().length > 0) {
      const q = criteria.query.trim();
      const unhashed = q.replace(/^[#]/, '').trim();
      where.OR = [
        { id: { contains: q, mode: 'insensitive' } },
        { id: { contains: unhashed, mode: 'insensitive' } },
        { orderId: { contains: q, mode: 'insensitive' } },
        { orderId: { contains: unhashed, mode: 'insensitive' } },
        { orderCode: { contains: q, mode: 'insensitive' } },
        { orderCode: { contains: unhashed, mode: 'insensitive' } },
        { customer: { contains: q, mode: 'insensitive' } },
        { reason: { contains: q, mode: 'insensitive' } },
      ];
    }

    // Phân trang
    const page = Math.max(1, criteria.page || 1);
    const limit = Math.max(1, Math.min(100, criteria.limit || 10));
    const offset = (page - 1) * limit;

    try {
      const [total, rows] = await Promise.all([
        this.prisma.supportCase.count({ where }),
        this.prisma.supportCase.findMany({
          where,
          skip: offset,
          take: limit,
          orderBy: {
            createdAt: 'desc',
          },
        }),
      ]);

      // Sắp xếp ưu tiên: Cao trước, sau đó mới nhất lên đầu
      const priorityWeight: Record<string, number> = {
        CAO: 1,
        HIGH: 1,
        'TRUNG BÌNH': 2,
        MEDIUM: 2,
        THẤP: 3,
        LOW: 3,
      };

      rows.sort((a, b) => {
        const wA = priorityWeight[(a.priority || '').toUpperCase()] || 3;
        const wB = priorityWeight[(b.priority || '').toUpperCase()] || 3;
        if (wA !== wB) return wA - wB;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      const totalPages = Math.ceil(total / limit) || 1;

      return {
        items: rows.map((r) => this.mapToDomain(r)),
        total,
        page,
        limit,
        totalPages,
      };
    } catch (err) {
      console.error('[PostgresSupportCaseRepository] search error:', (err as Error).message);
      return {
        items: [],
        total: 0,
        page,
        limit,
        totalPages: 1,
      };
    }
  }

  public async save(caseItem: SupportCase): Promise<void> {
    await this.prisma.supportCase.upsert({
      where: { id: caseItem.id },
      create: {
        id: caseItem.id,
        type: caseItem.type,
        orderId: caseItem.orderId,
        orderCode: caseItem.orderCode,
        userId: caseItem.userId,
        customer: caseItem.customer,
        reason: caseItem.reason,
        priority: caseItem.priority,
        status: caseItem.status,
        resolutionNote: caseItem.resolutionNote || null,
        resolvedBy: caseItem.resolvedBy || null,
        buyerEvidence: caseItem.buyerEvidence ? (caseItem.buyerEvidence as any) : null,
        sellerEvidence: caseItem.sellerEvidence ? (caseItem.sellerEvidence as any) : null,
        verdict: caseItem.verdict ? (caseItem.verdict as any) : null,
        slaDeadline: caseItem.slaDeadline || null,
        createdAt: caseItem.createdAt,
        updatedAt: caseItem.updatedAt,
      },
      update: {
        type: caseItem.type,
        orderId: caseItem.orderId,
        orderCode: caseItem.orderCode,
        userId: caseItem.userId,
        customer: caseItem.customer,
        reason: caseItem.reason,
        priority: caseItem.priority,
        status: caseItem.status,
        resolutionNote: caseItem.resolutionNote || null,
        resolvedBy: caseItem.resolvedBy || null,
        buyerEvidence: caseItem.buyerEvidence ? (caseItem.buyerEvidence as any) : null,
        sellerEvidence: caseItem.sellerEvidence ? (caseItem.sellerEvidence as any) : null,
        verdict: caseItem.verdict ? (caseItem.verdict as any) : null,
        slaDeadline: caseItem.slaDeadline || null,
        updatedAt: caseItem.updatedAt,
      },
    });
  }

  private mapToDomain(row: {
    id: string;
    type: string;
    orderId: string;
    orderCode: string;
    userId: string;
    customer: string;
    reason: string;
    priority: string;
    status: string;
    resolutionNote?: string | null;
    resolvedBy?: string | null;
    buyerEvidence?: any;
    sellerEvidence?: any;
    verdict?: any;
    slaDeadline?: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): SupportCase {
    const buyerEvidence = row.buyerEvidence
      ? typeof row.buyerEvidence === 'string'
        ? JSON.parse(row.buyerEvidence)
        : row.buyerEvidence
      : undefined;

    const sellerEvidence = row.sellerEvidence
      ? typeof row.sellerEvidence === 'string'
        ? JSON.parse(row.sellerEvidence)
        : row.sellerEvidence
      : undefined;

    const verdict = row.verdict
      ? typeof row.verdict === 'string'
        ? JSON.parse(row.verdict)
        : row.verdict
      : undefined;

    return new SupportCase({
      id: row.id,
      type: row.type,
      orderId: row.orderId,
      orderCode: row.orderCode,
      userId: row.userId,
      customer: row.customer,
      reason: row.reason,
      priority: row.priority as SupportCasePriority,
      status: row.status as SupportCaseStatus,
      resolutionNote: row.resolutionNote || undefined,
      resolvedBy: row.resolvedBy || undefined,
      buyerEvidence,
      sellerEvidence,
      verdict,
      slaDeadline: row.slaDeadline ? new Date(row.slaDeadline) : undefined,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    });
  }

  public async getSlaAnalytics(params: SlaAnalyticsParams): Promise<SlaAnalyticsResult> {
    const { from, to, fromStr, toStr, granularity } = params;

    const summaryRows = await this.prisma.$queryRaw<
      Array<{
        total_cases: bigint;
        open_cases: bigint;
        resolved_cases: bigint;
        on_time_resolved_cases: bigint;
        overdue_cases: bigint;
        near_overdue_cases: bigint;
        avg_handling_minutes: number | null;
      }>
    >`
      SELECT
        COUNT(*) AS total_cases,
        COUNT(*) FILTER (WHERE status IN ('PENDING', 'IN_PROGRESS')) AS open_cases,
        COUNT(*) FILTER (WHERE status IN ('RESOLVED', 'REJECTED')) AS resolved_cases,
        COUNT(*) FILTER (
          WHERE status IN ('RESOLVED', 'REJECTED')
            AND (sla_deadline IS NULL OR updated_at <= sla_deadline)
        ) AS on_time_resolved_cases,
        COUNT(*) FILTER (
          WHERE sla_deadline IS NOT NULL AND (
            (status IN ('PENDING', 'IN_PROGRESS') AND sla_deadline < NOW())
            OR (status IN ('RESOLVED', 'REJECTED') AND updated_at > sla_deadline)
          )
        ) AS overdue_cases,
        COUNT(*) FILTER (
          WHERE status IN ('PENDING', 'IN_PROGRESS')
            AND sla_deadline IS NOT NULL
            AND sla_deadline >= NOW()
            AND sla_deadline <= NOW() + INTERVAL '24 hours'
        ) AS near_overdue_cases,
        COALESCE(
          ROUND(
            (AVG(GREATEST(1, EXTRACT(EPOCH FROM (updated_at - created_at)) / 60.0))
              FILTER (WHERE status IN ('RESOLVED', 'REJECTED')))::numeric,
            2
          ),
          0
        )::float8 AS avg_handling_minutes
      FROM fulfillment_support_cases
      WHERE created_at >= ${from} AND created_at <= ${to}
    `;

    let periodFormat = Prisma.sql`to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`;
    if (granularity === 'week') {
      periodFormat = Prisma.sql`to_char(date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'IYYY-"W"IW')`;
    } else if (granularity === 'month') {
      periodFormat = Prisma.sql`to_char(date_trunc('month', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`;
    }

    const rowData = await this.prisma.$queryRaw<
      Array<{
        period: string;
        total_cases: bigint;
        resolved_cases: bigint;
        on_time_resolved_cases: bigint;
        overdue_cases: bigint;
        avg_handling_minutes: number | null;
      }>
    >`
      SELECT
        ${periodFormat} AS period,
        COUNT(*) AS total_cases,
        COUNT(*) FILTER (WHERE status IN ('RESOLVED', 'REJECTED')) AS resolved_cases,
        COUNT(*) FILTER (
          WHERE status IN ('RESOLVED', 'REJECTED')
            AND (sla_deadline IS NULL OR updated_at <= sla_deadline)
        ) AS on_time_resolved_cases,
        COUNT(*) FILTER (
          WHERE sla_deadline IS NOT NULL AND (
            (status IN ('PENDING', 'IN_PROGRESS') AND sla_deadline < NOW())
            OR (status IN ('RESOLVED', 'REJECTED') AND updated_at > sla_deadline)
          )
        ) AS overdue_cases,
        COALESCE(
          ROUND(
            (AVG(GREATEST(1, EXTRACT(EPOCH FROM (updated_at - created_at)) / 60.0))
              FILTER (WHERE status IN ('RESOLVED', 'REJECTED')))::numeric,
            2
          ),
          0
        )::float8 AS avg_handling_minutes
      FROM fulfillment_support_cases
      WHERE created_at >= ${from} AND created_at <= ${to}
      GROUP BY period
      ORDER BY period ASC
    `;

    const rowMap = new Map(
      rowData.map((r) => {
        const resolvedCases = Number(r.resolved_cases || 0);
        const onTimeResolvedCases = Number(r.on_time_resolved_cases || 0);
        return [
          r.period,
          {
            period: r.period,
            totalCases: Number(r.total_cases || 0),
            resolvedCases,
            onTimeResolvedCases,
            overdueCases: Number(r.overdue_cases || 0),
            avgHandlingMinutes: Number(r.avg_handling_minutes || 0),
            slaComplianceRate:
              resolvedCases > 0
                ? Math.round((onTimeResolvedCases / resolvedCases) * 10000) / 100
                : 100,
          },
        ];
      }),
    );

    const buckets = buildSlaPeriodBuckets(fromStr, toStr, granularity);
    const rows = buckets.map(
      (period) =>
        rowMap.get(period) || {
          period,
          totalCases: 0,
          resolvedCases: 0,
          onTimeResolvedCases: 0,
          overdueCases: 0,
          avgHandlingMinutes: 0,
          slaComplianceRate: 100,
        },
    );

    const s = summaryRows[0] || {};
    const resolvedCases = Number(s.resolved_cases || 0);
    const onTimeResolvedCases = Number(s.on_time_resolved_cases || 0);

    return {
      from: fromStr,
      to: toStr,
      granularity,
      summary: {
        totalCases: Number(s.total_cases || 0),
        openCases: Number(s.open_cases || 0),
        resolvedCases,
        onTimeResolvedCases,
        overdueCases: Number(s.overdue_cases || 0),
        nearOverdueCases: Number(s.near_overdue_cases || 0),
        avgHandlingMinutes: Number(s.avg_handling_minutes || 0),
        slaComplianceRate:
          resolvedCases > 0 ? Math.round((onTimeResolvedCases / resolvedCases) * 10000) / 100 : 100,
      },
      rows,
    };
  }

  private async seedInitialCases(): Promise<void> {
    const samples = loadSeedSupportCases();

    for (const item of samples) {
      await this.save(item);
    }

    console.log(
      `[PostgresSupportCaseRepository] Đã khởi tạo ${samples.length} support cases mẫu từ seed JSON vào PostgreSQL (Prisma ORM) thành công.`,
    );
  }
}
