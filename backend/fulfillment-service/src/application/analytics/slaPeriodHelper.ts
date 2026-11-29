import {
  SlaAnalyticsParams,
  SlaAnalyticsResult,
  SlaGranularity,
} from '../../domain/repositories/ISupportCaseRepository';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface SlaCaseSample {
  status: string;
  slaDeadline?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function formatVnDate(date: Date): string {
  return new Date(date.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

export function getIsoWeekKey(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const isoYear = utc.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

export function getSlaPeriodKey(date: Date, granularity: SlaGranularity): string {
  const vnDateStr = formatVnDate(date);
  if (granularity === 'month') return vnDateStr.slice(0, 7);
  if (granularity === 'week') return getIsoWeekKey(vnDateStr);
  return vnDateStr;
}

export function buildSlaPeriodBuckets(
  fromStr: string,
  toStr: string,
  granularity: SlaGranularity,
): string[] {
  const [fy, fm, fd] = fromStr.split('-').map(Number);
  const [ty, tm, td] = toStr.split('-').map(Number);
  const start = new Date(Date.UTC(fy, fm - 1, fd));
  const end = new Date(Date.UTC(ty, tm - 1, td));
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return [];

  const buckets: string[] = [];
  const seen = new Set<string>();

  if (granularity === 'month') {
    let year = fy;
    let month = fm;
    while (year < ty || (year === ty && month <= tm)) {
      const key = `${year}-${String(month).padStart(2, '0')}`;
      if (!seen.has(key)) {
        seen.add(key);
        buckets.push(key);
      }
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
    return buckets;
  }

  for (let cur = new Date(start); cur <= end; cur.setUTCDate(cur.getUTCDate() + 1)) {
    const dayStr = cur.toISOString().slice(0, 10);
    const key = granularity === 'week' ? getIsoWeekKey(dayStr) : dayStr;
    if (!seen.has(key)) {
      seen.add(key);
      buckets.push(key);
    }
  }

  return buckets;
}

/**
 * Tổng hợp chỉ số SLA từ dữ liệu đã truy vấn qua Prisma ORM hoặc In-Memory repository.
 */
export function aggregateSlaAnalytics(
  casesInRange: SlaCaseSample[],
  params: SlaAnalyticsParams,
): SlaAnalyticsResult {
  const { fromStr, toStr, granularity } = params;
  const now = Date.now();
  const in24Hours = now + 24 * 60 * 60 * 1000;

  const isResolved = (status: string) => status === 'RESOLVED' || status === 'REJECTED';
  const isOverdue = (c: SlaCaseSample, status: string) => {
    if (!c.slaDeadline) return false;
    const deadlineMs = new Date(c.slaDeadline).getTime();
    if (!isResolved(status)) return deadlineMs < now;
    return new Date(c.updatedAt).getTime() > deadlineMs;
  };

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

  for (const c of casesInRange) {
    const status = String(c.status || '').toUpperCase();
    const createdAt = new Date(c.createdAt);
    const updatedAt = new Date(c.updatedAt);
    const key = getSlaPeriodKey(createdAt, granularity);

    const bucket = bucketMap.get(key) || {
      total: 0,
      resolved: 0,
      onTime: 0,
      overdue: 0,
      mins: [],
    };
    bucket.total += 1;

    const resolved = isResolved(status);
    if (isOverdue(c, status)) {
      overdueCases += 1;
      bucket.overdue += 1;
    }

    if (resolved) {
      resolvedCases += 1;
      bucket.resolved += 1;
      if (!c.slaDeadline || updatedAt.getTime() <= new Date(c.slaDeadline).getTime()) {
        onTimeResolvedCases += 1;
        bucket.onTime += 1;
      }
      const mins = Math.max(1, (updatedAt.getTime() - createdAt.getTime()) / 60000);
      allHandlingMins.push(mins);
      bucket.mins.push(mins);
    } else {
      openCases += 1;
      if (c.slaDeadline) {
        const deadlineMs = new Date(c.slaDeadline).getTime();
        if (deadlineMs >= now && deadlineMs <= in24Hours) {
          nearOverdueCases += 1;
        }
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
      totalCases: casesInRange.length,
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
