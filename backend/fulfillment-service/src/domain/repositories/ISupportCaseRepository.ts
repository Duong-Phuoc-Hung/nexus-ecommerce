import { SupportCase } from '../entities/SupportCase';

export interface SupportCaseSearchCriteria {
  userId?: string;
  orderId?: string;
  status?: string;
  priority?: string;
  query?: string;
  page?: number;
  limit?: number;
}

export interface SupportCaseSearchPage {
  items: SupportCase[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type SlaGranularity = 'day' | 'week' | 'month';

export interface SlaAnalyticsParams {
  from: Date;
  to: Date;
  fromStr: string;
  toStr: string;
  granularity: SlaGranularity;
}

export interface SlaAnalyticsRow {
  period: string;
  totalCases: number;
  resolvedCases: number;
  onTimeResolvedCases: number;
  overdueCases: number;
  avgHandlingMinutes: number;
  slaComplianceRate: number;
}

export interface SlaAnalyticsResult {
  from: string;
  to: string;
  granularity: SlaGranularity;
  summary: {
    totalCases: number;
    openCases: number;
    resolvedCases: number;
    onTimeResolvedCases: number;
    overdueCases: number;
    nearOverdueCases: number;
    avgHandlingMinutes: number;
    slaComplianceRate: number;
  };
  rows: SlaAnalyticsRow[];
}

export interface ISupportCaseRepository {
  findById(id: string): Promise<SupportCase | null>;
  findByOrderId(orderId: string): Promise<SupportCase | null>;
  findAllByOrderId?(orderIds: string | string[]): Promise<SupportCase[]>;
  search(criteria: SupportCaseSearchCriteria): Promise<SupportCaseSearchPage>;
  save(caseItem: SupportCase): Promise<void>;
  getSlaAnalytics?(params: SlaAnalyticsParams): Promise<SlaAnalyticsResult>;
}
