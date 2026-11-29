import { SupportCase } from '../../domain/entities/SupportCase';
import {
  ISupportCaseRepository,
  SlaAnalyticsParams,
  SlaAnalyticsResult,
  SupportCaseSearchCriteria,
  SupportCaseSearchPage,
} from '../../domain/repositories/ISupportCaseRepository';
import { loadSeedSupportCases } from '../seeds/fulfillmentSeedLoader';
import { aggregateSlaAnalytics } from '../../application/analytics/slaPeriodHelper';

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
    const inRange = Array.from(this.cases.values()).filter(
      (c) => c.createdAt >= params.from && c.createdAt <= params.to,
    );
    return aggregateSlaAnalytics(inRange, params);
  }
}
