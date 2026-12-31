// التعلم من نتايج قرارات المحل نفسه
export type Past = { kind: string | null; product_id: string | null; status: string; success: boolean | null; decided_at: string | null }

// قبل ما تتجمع خبرة، الاعتماد على تقدير القاعدة. وزنه يساوي ١٠ تجارب.
const PRIOR_WEIGHT = 10

export function learned(kind: string, prior: number, history: Past[]) {
  const results = history.filter((d) => d.kind === kind && d.success !== null)
  const wins = results.filter((d) => d.success).length
  const percent = Math.round((prior * PRIOR_WEIGHT + wins * 100) / (PRIOR_WEIGHT + results.length))
  const share = Math.round((results.length / (PRIOR_WEIGHT + results.length)) * 100)
  return { percent, share, tested: results.length }
}

// المدير رفض نفس القرار على نفس الصنف قريب، يبقى متعرضوش تاني دلوقتي
export function rejectedRecently(kind: string, product: string, history: Past[], now = Date.now()) {
  return history.some((d) => d.kind === kind && d.product_id === product && d.status === 'rejected'
    && d.decided_at !== null && now - Date.parse(d.decided_at) < 14 * 86400000)
}
