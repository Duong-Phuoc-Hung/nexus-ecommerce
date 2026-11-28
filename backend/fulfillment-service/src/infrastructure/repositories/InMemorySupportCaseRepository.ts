import { SupportCase } from '../../domain/entities/SupportCase';
import {
  ISupportCaseRepository,
  SlaAnalyticsParams,
  SlaAnalyticsResult,
  SupportCaseSearchCriteria,
  SupportCaseSearchPage,
} from '../../domain/repositories/ISupportCaseRepository';
import { loadSeedSupportCases } from '../seeds/fulfillmentSeedLoader';
import {
  buildSlaPeriodBuckets,
  getSlaPeriodKey,
} from '../../application/analytics/slaPeriodHelper';

export class InMemorySupportCaseRepository implements ISupportCaseRepository {
  private cases: Map<string, SupportCase> = new Map();

  constructor() {
    this.seedInitialData();
  }

  private seedInitialData(): void {
    const samples = loadSeedSupportCases();
    for (const sc of samples) {
      this.cases.set(sc.id, sc);
    }
  }

  public async findById(id: string): Promise<SupportCase | null> {
    const clean = id.replace(/^[#]/, '').trim();
    return this.cases.get(clean.toUpperCase()) || this.cases.get(clean) || null;
  }

  public async findAllByOrderId(orderIds: string | string[]): Promise<SupportCase[]> {
    const candidates = new Set(
      (Array.isArray(orderIds) ? orderIds : [orderIds])
        .map((v) =>
          String(v || '')
            .replace(/^[#]/, '')
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean),
    );
    if (candidates.size === 0) return [];
    return Array.from(this.cases.values())
      .filter(
        (c) => candidates.has(c.orderId.toLowerCase()) || candidates.has(c.orderCode.toLowerCase()),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  public async findByOrderId(orderId: string): Promise<SupportCase | null> {
    const found = await this.findAllByOrderId(orderId);
    return found[0] || null;
  }

  public async search(criteria: SupportCaseSearchCriteria): Promise<SupportCaseSearchPage> {
    let items = Array.from(this.cases.values());

    if (criteria.userId && criteria.userId.trim()) {
      items = items.filter((c) => c.userId.toLowerCase() === criteria.userId!.trim().toLowerCase());
    }

    if (criteria.orderId && criteria.orderId.trim()) {
      const targetOrder = criteria.orderId.replace(/^[#]/, '').trim().toLowerCase();
      items = items.filter((c) => c.orderId.toLowerCase() === targetOrder);
    }

    if (criteria.status && criteria.status.trim()) {
      items = items.filter((c) => c.status.toLowerCase() === criteria.status!.trim().toLowerCase());
    }

    if (criteria.priority && criteria.priority.trim()) {
      items = items.filter(
        (c) => c.priority.toLowerCase() === criteria.priority!.trim().toLowerCase(),
      );
    }

    if (criteria.query && criteria.query.trim()) {
      const q = criteria.query.replace(/^[#]/, '').trim().toLowerCase();
      items = items.filter(
        (c) =>
          c.id.toLowerCase().includes(q) ||
          c.orderId.toLowerCase().includes(q) ||
          c.orderCode.toLowerCase().includes(q) ||
          c.customer.toLowerCase().includes(q) ||
          c.reason.toLowerCase().includes(q),
      );
    }

    // Sắp xếp ưu tiên: Cao trước, sau đó mới nhất lên đầu
    items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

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

  public async save(caseItem: SupportCase): Promise<void> {
    this.cases.set(caseItem.id, caseItem);
  }

  public async getSlaAnalytics(params: SlaAnalyticsParams): Promise<SlaAnalyticsResult> {
    const { from, to, fromStr, toStr, granularity } = params;
    const now = Date.now();
    const in24Hours = now + 24 * 60 * 60 * 1000;
    const inRange = Array.from(this.cases.values()).filter(
      (c) => c.createdAt >= from && c.createdAt <= to,
    );

    const isResolved = (status: string) => status === 'RESOLVED' || status === 'REJECTED';
    const isOverdue = (c: SupportCase) =>
      Boolean(c.slaDeadline) &&
      ((!isResolved(c.status) && c.slaDeadline!.getTime() < now) ||
        (isResolved(c.status) && c.updatedAt.getTime() > c.slaDeadline!.getTime()));

    const bucketMap = new Map<
      string,
      { total: number; resolved: number; onTime: number; overdue: number; mins: number[] }
    >();
    let openCases = 0;
    let resolvedCases = 0;
    let onTimeResolvedCases = 0;
    let overdueCases = 0;
    let nearOverdueCases = 0;
    const allHandlingMins: number[] = [];

    for (const c of inRange) {
      const key = getSlaPeriodKey(c.createdAt, granularity);
      const bucket = bucketMap.get(key) || {
        total: 0,
        resolved: 0,
        onTime: 0,
        overdue: 0,
        mins: [],
      };
      bucket.total += 1;

      const resolved = isResolved(c.status);
      const overdue = isOverdue(c);
      if (overdue) {
        overdueCases += 1;
        bucket.overdue += 1;
      }

      if (resolved) {
        resolvedCases += 1;
        bucket.resolved += 1;
        if (!c.slaDeadline || c.updatedAt.getTime() <= c.slaDeadline.getTime()) {
          onTimeResolvedCases += 1;
          bucket.onTime += 1;
        }
        const mins = Math.max(1, (c.updatedAt.getTime() - c.createdAt.getTime()) / 60000);
        allHandlingMins.push(mins);
        bucket.mins.push(mins);
      } else {
        openCases += 1;
        if (
          c.slaDeadline &&
          c.slaDeadline.getTime() >= now &&
          c.slaDeadline.getTime() <= in24Hours
        ) {
          nearOverdueCases += 1;
        }
      }

      bucketMap.set(key, bucket);
    }

    const avg = (arr: number[]) =>
      arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100 : 0;

    const rows = buildSlaPeriodBuckets(fromStr, toStr, granularity).map((period) => {
      const b = bucketMap.get(period);
      if (!b) {
        return {
          period,
          totalCases: 0,
          resolvedCases: 0,
          onTimeResolvedCases: 0,
          overdueCases: 0,
          avgHandlingMinutes: 0,
          slaComplianceRate: 100,
        };
      }
      return {
        period,
        totalCases: b.total,
        resolvedCases: b.resolved,
        onTimeResolvedCases: b.onTime,
        overdueCases: b.overdue,
        avgHandlingMinutes: avg(b.mins),
        slaComplianceRate: b.resolved > 0 ? Math.round((b.onTime / b.resolved) * 10000) / 100 : 100,
      };
    });

    return {
      from: fromStr,
      to: toStr,
      granularity,
      summary: {
        totalCases: inRange.length,
        openCases,
        resolvedCases,
        onTimeResolvedCases,
        overdueCases,
        nearOverdueCases,
        avgHandlingMinutes: avg(allHandlingMins),
        slaComplianceRate:
          resolvedCases > 0 ? Math.round((onTimeResolvedCases / resolvedCases) * 10000) / 100 : 100,
      },
      rows,
    };
  }
}
