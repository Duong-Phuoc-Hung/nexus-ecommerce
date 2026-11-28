import { PostgresAdminOrderReader } from '../../infrastructure/repositories/PostgresAdminOrderReader';
import { AnalyticsGranularity, formatVnDate } from './datePeriodHelper';

function resolveServiceUrl(
  envUrl: string | undefined,
  envPort: string | undefined,
  defaultPort: number,
): string {
  const raw = envUrl || `http://127.0.0.1:${envPort || defaultPort}`;
  return raw.replace('http://localhost:', 'http://127.0.0.1:').replace(/\/+$/, '');
}

export class AdminDashboardReportService {
  constructor(private readonly adminOrderReader: PostgresAdminOrderReader) {}

  private getServiceUrls() {
    return {
      user: resolveServiceUrl(process.env.USER_SERVICE_URL, process.env.USER_SERVICE_PORT, 4001),
      auction: resolveServiceUrl(
        process.env.AUCTION_SERVICE_URL,
        process.env.AUCTION_SERVICE_PORT,
        4004,
      ),
      fulfillment: resolveServiceUrl(
        process.env.FULFILLMENT_SERVICE_URL,
        process.env.FULFILLMENT_SERVICE_PORT,
        4005,
      ),
    };
  }

  public async getDashboardSummary(authHeader?: string): Promise<any> {
    const ordersMetrics = await this.adminOrderReader.getDashboardOrderMetrics();
    const urls = this.getServiceUrls();
    const authHeaders = authHeader ? { Authorization: authHeader } : undefined;

    // Gọi các service ngoài an toàn với timeout 2s và fallback null khi service ngoài tắt
    const [sellerApps, auctions, supportSummary] = await Promise.all([
      this.fetchSafe(
        `${urls.user}/api/v1/admin/seller-applications?status=PENDING&limit=1`,
        (data) => (typeof data?.pagination?.total === 'number' ? data.pagination.total : null),
        authHeaders,
      ),
      this.fetchSafe(`${urls.auction}/api/v1/auctions/summary`, (data) =>
        data?.data
          ? {
              scheduled: Number(data.data.scheduled || 0),
              active: Number(data.data.active || 0),
              extended: Number(data.data.extended || 0),
              ended: Number(data.data.ended || 0),
            }
          : null,
      ),
      this.fetchSafe(
        `${urls.fulfillment}/api/v1/support/dashboard/summary`,
        (data) => (data?.data ? data.data : null),
        authHeaders,
      ),
    ]);

    const openDisputes = supportSummary
      ? Number(supportSummary.pendingCases || 0) + Number(supportSummary.processingCases || 0)
      : null;

    return {
      orders: ordersMetrics,
      sellerApplicationsPending: sellerApps,
      auctions: auctions || { scheduled: 0, active: 0, extended: 0, ended: 0 },
      openDisputes,
      slaSummary: supportSummary?.metrics
        ? {
            averageHandlingTimeMinutes: Number(
              supportSummary.metrics.averageHandlingTimeMinutes || 0,
            ),
            nearOverdueCount: Number(supportSummary.metrics.nearOverdueCount || 0),
          }
        : null,
      generatedAt: new Date().toISOString(),
    };
  }

  public async getSellerDashboardSummary(sellerId: string): Promise<any> {
    const ordersMetrics = await this.adminOrderReader.getDashboardOrderMetrics(sellerId);
    const urls = this.getServiceUrls();

    const auctions = await this.fetchSafe(
      `${urls.auction}/api/v1/auctions/summary?sellerId=${encodeURIComponent(sellerId)}`,
      (data) =>
        data?.data
          ? {
              scheduled: Number(data.data.scheduled || 0),
              active: Number(data.data.active || 0),
              extended: Number(data.data.extended || 0),
              ended: Number(data.data.ended || 0),
            }
          : null,
    );

    return {
      sellerId,
      orders: ordersMetrics,
      auctions: auctions || { scheduled: 0, active: 0, extended: 0, ended: 0 },
      generatedAt: new Date().toISOString(),
    };
  }

  public async getReports(params: {
    from?: string;
    to?: string;
    granularity?: string;
    sellerId?: string;
  }): Promise<any> {
    const { fromStr, toStr, granularity, fromDate, toDate } =
      this.validateAndNormalizeDates(params);

    const urls = this.getServiceUrls();
    const auctionQuery = new URLSearchParams({
      from: fromStr,
      to: toStr,
      granularity,
      ...(params.sellerId ? { sellerId: params.sellerId } : {}),
    });

    const [reportData, auctionBreakdown] = await Promise.all([
      this.adminOrderReader.getReports({
        from: fromDate,
        to: toDate,
        granularity,
        fromStr,
        toStr,
        sellerId: params.sellerId,
      }),
      this.fetchSafe(`${urls.auction}/api/v1/auctions/summary?${auctionQuery}`, (data) =>
        data?.data
          ? {
              completedInRange: Number(data.data.completedInRange || 0),
              completedByPeriod:
                data.data.completedByPeriod && typeof data.data.completedByPeriod === 'object'
                  ? (data.data.completedByPeriod as Record<string, number>)
                  : {},
            }
          : null,
      ),
    ]);

    const completedByPeriod = auctionBreakdown?.completedByPeriod || {};
    const rows = reportData.rows.map((row) => ({
      ...row,
      completedAuctions: Number(completedByPeriod[row.period] || 0),
    }));

    return {
      from: fromStr,
      to: toStr,
      granularity,
      ...(params.sellerId ? { sellerId: params.sellerId } : {}),
      summary: {
        ...reportData.summary,
        completedAuctions:
          auctionBreakdown?.completedInRange ?? reportData.summary.completedAuctions,
      },
      growth: reportData.growth,
      statusBreakdown: reportData.statusBreakdown,
      rows,
    };
  }

  public async getSellerAnalytics(
    sellerId: string,
    params: {
      from?: string;
      to?: string;
      granularity?: string;
    },
  ): Promise<any> {
    return this.getReports({ ...params, sellerId });
  }

  public async exportReportsCsv(params: {
    from?: string;
    to?: string;
    granularity?: string;
  }): Promise<{ filename: string; csv: string }> {
    const report = await this.getReports(params);
    const filename = `nexus-report-${report.from}_${report.to}.csv`;

    // UTF-8 BOM (\uFEFF) giúp Excel trên Windows mở trực tiếp không bị lỗi font tiếng Việt
    let csv = '\uFEFF';
    csv +=
      'Kỳ báo cáo,Số đơn hàng,Đơn hoàn tất,Đơn hủy hoặc hoàn,Doanh thu (VND),Tiền hoàn trả (VND),Đấu giá hoàn tất\r\n';

    for (const row of report.rows) {
      csv += `"${row.period}",${row.orders},${row.completedOrders},${row.cancelledOrRefunded},${row.revenue},${row.refundedAmount},${row.completedAuctions}\r\n`;
    }

    const s = report.summary;
    csv += `"TỔNG CỘNG",${s.totalOrders},${s.completedOrders},${s.cancelledOrders + s.refundedOrders},${s.grossRevenue},${s.refundedAmount},${s.completedAuctions}\r\n`;

    return { filename, csv };
  }

  private validateAndNormalizeDates(params: { from?: string; to?: string; granularity?: string }): {
    fromStr: string;
    toStr: string;
    granularity: AnalyticsGranularity;
    fromDate: Date;
    toDate: Date;
  } {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    const now = new Date();

    let toStr = params.to || formatVnDate(now);
    if (!dateRegex.test(toStr)) {
      toStr = formatVnDate(now);
    }

    const thirtyDaysAgo = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
    let fromStr = params.from || formatVnDate(thirtyDaysAgo);
    if (!dateRegex.test(fromStr)) {
      fromStr = formatVnDate(thirtyDaysAgo);
    }

    const fromDate = new Date(`${fromStr}T00:00:00.000+07:00`);
    const toDate = new Date(`${toStr}T23:59:59.999+07:00`);

    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime()) || fromDate > toDate) {
      const err: any = new Error('Khoảng thời gian không hợp lệ (from phải nhỏ hơn hoặc bằng to).');
      err.code = 'INVALID_DATE_RANGE';
      err.status = 400;
      throw err;
    }

    const diffDays = Math.ceil((toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays > 365) {
      const err: any = new Error('Khoảng thời gian thống kê tối đa là 365 ngày.');
      err.code = 'INVALID_DATE_RANGE';
      err.status = 400;
      throw err;
    }

    let granularity: AnalyticsGranularity = 'day';
    if (params.granularity === 'week' || params.granularity === 'month') {
      granularity = params.granularity;
    }

    return { fromStr, toStr, granularity, fromDate, toDate };
  }

  private async fetchSafe<T>(
    url: string,
    transform: (data: any) => T | null,
    headers?: Record<string, string>,
  ): Promise<T | null> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(url, { signal: controller.signal, headers });
      clearTimeout(timer);
      if (!res.ok) return null;
      const json = await res.json();
      return transform(json);
    } catch {
      return null;
    }
  }
}
