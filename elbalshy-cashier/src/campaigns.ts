export type Campaign = { id: string; name: string; kind: 'offer' | 'online'; category: string | null
  percent: number | null; spend_egp: number; starts_at: string; ends_at: string; pieces: number; sales_egp: number
  net_egp: number; invoices: number; no_cost: number; before_sales_egp: number; before_net_egp: number }

const round = (n: number) => Math.round(n * 100) / 100

// نصيحة مبنية على صافي الربح قبل وأثناء الحملة
export function advice(c: Campaign, now = Date.now()) {
  const days = (Math.min(Date.parse(c.ends_at), now) - Date.parse(c.starts_at)) / 86400000
  if (days < 3) return 'لسه بدري على الحكم، استنى ٣ أيام على الأقل'
  if (!c.pieces) return 'مفيش مبيعات للحملة دي، غيّر العرض أو طريقة الإعلان عنه'
  const change = round(c.net_egp - c.before_net_egp)
  if (change <= 0) return c.kind === 'offer'
    ? 'صافي الربح أقل من قبل العرض: وقفه أو قلل نسبة الخصم'
    : 'المبيعات مغطتش تكلفة الإعلان: وقفه أو غيّر الإعلان والجمهور'
  return `صافي الربح زاد ${change} جنيه عن نفس المدة قبلها، كمّل وتابع المخزون`
}
