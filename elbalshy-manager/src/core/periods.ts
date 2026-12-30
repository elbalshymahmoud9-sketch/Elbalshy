export const periods = [
  { key: 'day', label: 'اليوم' },
  { key: 'week', label: 'أسبوع' },
  { key: 'month', label: 'شهر' },
  { key: 'm3', label: '٣ شهور' },
  { key: 'm6', label: '٦ شهور' },
  { key: 'year', label: 'سنة' },
] as const;

export type Period = (typeof periods)[number]['key'];
export type Bucket = { from: number; to: number; label: string };

const dm = (d: Date) => `${d.getDate()}/${d.getMonth() + 1}`;

// أعمدة الفترة الحالية (offset = 0) أو الفترة اللي قبلها بنفس الطول (offset = 1)
export function buckets(period: Period, offset = 0, now = new Date()): Bucket[] {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  if (period === 'day')
    return Array.from({ length: 24 }, (_, h) => ({
      from: new Date(y, m, d - offset, h).getTime(),
      to: new Date(y, m, d - offset, h + 1).getTime(),
      label: String(h),
    }));
  if (period === 'm6' || period === 'year') {
    const n = period === 'm6' ? 6 : 12;
    return Array.from({ length: n }, (_, i) => {
      const start = new Date(y, m - n + 1 + i - offset * n, 1);
      return {
        from: start.getTime(),
        to: new Date(start.getFullYear(), start.getMonth() + 1, 1).getTime(),
        label: String(start.getMonth() + 1),
      };
    });
  }
  const [n, size] = period === 'week' ? [7, 1] : period === 'month' ? [30, 1] : [13, 7];
  const first = d + 1 - n * size * (offset + 1);
  return Array.from({ length: n }, (_, i) => {
    const start = new Date(y, m, first + i * size);
    return { from: start.getTime(), to: new Date(y, m, first + (i + 1) * size).getTime(), label: dm(start) };
  });
}

// نهاية المقارنة: نفس النقطة من الفترة اللي فاتت، عشان فترة ناقصة متتقارنش بفترة كاملة
export function previousCutoff(period: Period, now = new Date()) {
  const current = buckets(period, 0, now), previous = buckets(period, 1, now);
  return previous[0].from + Math.min(now.getTime() - current[0].from, previous.at(-1)!.to - previous[0].from);
}

export function totals(sales: { total: number; created_at: number }[], list: Bucket[]) {
  return list.map((b) =>
    sales.reduce((n, s) => (s.created_at >= b.from && s.created_at < b.to ? n + s.total : n), 0));
}
