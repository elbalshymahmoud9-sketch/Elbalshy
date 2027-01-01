import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export const URL = import.meta.env.VITE_SUPABASE_URL as string
export const KEY = import.meta.env.VITE_SUPABASE_KEY as string
export const supabase = createClient(URL, KEY)

export const latin = (v: string) =>
  v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').trim()
export const money = (piastres: number) => piastres / 100

export async function all(client: SupabaseClient, table: string, order: string[]) {
  const rows: any[] = []
  for (let from = 0; ; from += 500) {
    let q = client.from(table).select('*')
    for (const column of order) q = q.order(column)
    const { data, error } = await q.range(from, from + 499)
    if (error) throw new Error(error.message)
    rows.push(...data)
    if (data.length < 500) return rows
  }
}

export type Item = { key: string; productId: string; size: string; name: string; category: string; price: number; qty: number; code: number }
export type Label = { name: string; size: string; code: number; price: number; count: number }
// الكود اللي على القطعة: كود الصنف وبعده المقاس
export const pieceCode = (code: number, size: string) => `${code}${size}`

export async function loadStock(client: SupabaseClient): Promise<Item[]> {
  const [products, receipts, received, sales, sold, returned] = await Promise.all([
    all(client, 'products', ['id']), all(client, 'receipts', ['id']), all(client, 'receipt_lines', ['receipt_id', 'size']),
    all(client, 'sales', ['id']), all(client, 'sale_lines', ['sale_id', 'product_id', 'size']),
    all(client, 'returns', ['id']),
  ])
  const receipt = new Map(receipts.filter((r) => !r.voided_at).map((r) => [r.id, r.product_id]))
  const sale = new Set(sales.filter((s) => !s.voided_at).map((s) => s.id))
  const qty = new Map<string, number>()
  const move = (key: string, n: number) => qty.set(key, (qty.get(key) ?? 0) + n)
  for (const l of received) if (receipt.has(l.receipt_id)) move(`${receipt.get(l.receipt_id)}|${l.size}`, l.qty)
  for (const l of sold) if (sale.has(l.sale_id)) move(`${l.product_id}|${l.size}`, -l.qty)
  for (const r of returned) if (sale.has(r.sale_id)) move(`${r.product_id}|${r.size}`, r.qty)
  const product = new Map(products.map((p) => [p.id, p]))
  return [...qty].map(([key, n]) => {
    const [productId, size] = key.split('|')
    const p = product.get(productId)
    return { key, productId, size, code: p.code, category: p.category, name: `${p.model} - ${p.color}`, price: p.price, qty: n }
  }).sort((a, b) => a.name.localeCompare(b.name) || Number(a.size) - Number(b.size))
}
