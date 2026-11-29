export type AnalyticsGranularity = 'day' | 'week' | 'month';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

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

export function getOrderPeriodKey(date: Date, granularity: AnalyticsGranularity): string {
  const vnDate = formatVnDate(date);
  if (granularity === 'month') return vnDate.slice(0, 7);
  if (granularity === 'week') return getIsoWeekKey(vnDate);
  return vnDate;
}

/**
 * Sinh danh sách liên tục các kỳ (day | week | month) trong khoảng [fromStr..toStr]
 * để biểu đồ time-series không bị khuyết điểm dữ liệu ở những ngày không có phát sinh.
 */
export function buildPeriodBuckets(
  fromStr: string,
  toStr: string,
  granularity: AnalyticsGranularity,
): string[] {
  const [fy, fm, fd] = fromStr.split('-').map(Number);
  const [ty, tm, td] = toStr.split('-').map(Number);
  const start = new Date(Date.UTC(fy, fm - 1, fd));
  const end = new Date(Date.UTC(ty, tm - 1, td));

  if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
    return [];
  }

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

export function computeGrowthPercent(current: number, previous: number): number {
  if (previous > 0) {
    return Math.round(((current - previous) / previous) * 10000) / 100;
  }
  return current > 0 ? 100 : 0;
}
