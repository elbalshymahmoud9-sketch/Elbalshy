// التعلم من نتايج قرارات المحل نفسه
export type Past = { kind: string | null; product_id: string | null; status: string; success: boolean | null; decided_at: string | null
  reject_reason: string | null; baseline: { discount?: number } | null }

// قبل ما تتجمع خبرة، الاعتماد على تقدير القاعدة. وزنه يساوي ١٠ تجارب.
const PRIOR_WEIGHT = 10

export function learned(kind: string, prior: number, history: Past[]) {
  const results = history.filter((d) => d.kind === kind && d.success !== null)
  const wins = results.filter((d) => d.success).length
  const percent = Math.round((prior * PRIOR_WEIGHT + wins * 100) / (PRIOR_WEIGHT + results.length))
  const share = Math.round((results.length / (PRIOR_WEIGHT + results.length)) * 100)
  return { percent, share, tested: results.length }
}

const DAY = 86400000

// رفض "مش وقته" يوقف الاقتراح أسبوعين، و"مش مقتنع" شهرين
export function rejectedRecently(kind: string, product: string, history: Past[], now = Date.now()) {
  return history.some((d) => d.kind === kind && d.product_id === product && d.status === 'rejected'
    && d.reject_reason !== 'too_big' && d.decided_at !== null
    && now - Date.parse(d.decided_at) < (d.reject_reason === 'unconvinced' ? 60 : 14) * DAY)
}

// أنسب نسبة خصم من تجارب المحل. لو المدير قال "الخصم كبير" على الصنف، يقترح أقل منه بس.
export function bestDiscount(product: string, history: Past[], now = Date.now()): number | null {
  const limit = Math.min(...history.filter((d) => d.product_id === product && d.reject_reason === 'too_big'
    && d.decided_at !== null && now - Date.parse(d.decided_at) < 60 * DAY).map((d) => d.baseline?.discount ?? 10), 100)
  const score = (percent: number) => {
    const tried = history.filter((d) => d.kind === 'discount' && d.success !== null && d.baseline?.discount === percent)
    return (tried.filter((d) => d.success).length + 1) / (tried.length + 2)
  }
  let best: number | null = null
  for (const percent of [15, 10, 20])
    if (percent < limit && (best === null || score(percent) > score(best))) best = percent
  return best
}
