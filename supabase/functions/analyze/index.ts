import { createClient } from 'npm:@supabase/supabase-js@2'

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })

type Product = { id: string; model: string; color: string; price_egp: number; cost_egp: number | null
  in_stock: number; sold_30d: number; sizes: Record<string, number>; age_days: number }

// تحليل مجاني بقواعد ثابتة على أرقام المحل. النسبة تقدير تقريبي مش ضمان.
function advise(products: Product[]) {
  const out: { title: string; reason: string; success_percent: number; consequences: string; plan: string
    product_id: string | null; new_price_egp: number | null; weight: number }[] = []
  for (const p of products) {
    const name = `${p.model} - ${p.color}`
    if (p.age_days >= 45 && p.sold_30d === 0 && p.in_stock >= 3 && p.cost_egp) {
      const price = Math.max(Math.ceil(p.cost_egp * 1.1), Math.round(p.price_egp * 0.85))
      if (price < p.price_egp) out.push({
        title: `خصم على ${name}`,
        reason: `بقاله ${p.age_days} يوم عندك، وفاضل ${p.in_stock} قطعة وما اتباعش منه حاجة آخر ٣٠ يوم`,
        success_percent: 55, product_id: p.id, new_price_egp: price, weight: p.in_stock * p.cost_egp,
        consequences: `ممكن يحرك البضاعة الراكدة، بس ربح القطعة هيقل ${p.price_egp - price} جنيه ومفيش ضمان إنه يتباع`,
        plan: 'وافق والسعر يتغير، واعرضه في مكان ظاهر وتابعه أسبوعين',
      })
    } else if (p.sold_30d >= 4 && p.in_stock <= p.sold_30d / 2) {
      const missing = Object.entries(p.sizes).filter(([, n]) => n <= 0).map(([size]) => size)
      out.push({
        title: `اطلب كمية من ${name}`,
        reason: `اتباع منه ${p.sold_30d} قطعة في ٣٠ يوم وفاضل ${p.in_stock} بس` +
          (missing.length ? `، والمقاسات ${missing.join('، ')} خلصت` : ''),
        success_percent: 70, product_id: null, new_price_egp: null, weight: p.sold_30d * p.price_egp * 10,
        consequences: 'هتلحق الطلب بدل ما تضيع بيعات، بس لو الطلب وقع هتفضل فلوس محبوسة في المخزن',
        plan: `كلم المورد واطلب حوالي ${Math.max(1, p.sold_30d - p.in_stock)} قطعة`,
      })
    }
  }
  return out.sort((x, y) => y.weight - x.weight).slice(0, 3)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const me = await supabase.from('members').select('tenant_id, role').single()
  if (me.error || me.data.role !== 'owner') return reply({ error: 'التحليل للمدير العام بس' }, 403)
  const summary = await supabase.rpc('store_summary')
  if (summary.error) return reply({ error: summary.error.message }, 500)
  if (!summary.data.products.length) return reply({ error: 'سجّل بضاعة ومبيعات الأول عشان أقدر أحلل' }, 400)

  // متكررش قرار لسه مستني رأي المدير
  const waiting = await supabase.from('decisions').select('title').eq('status', 'pending')
  if (waiting.error) return reply({ error: waiting.error.message }, 500)
  const titles = new Set(waiting.data.map((d) => d.title))
  const decisions = advise(summary.data.products).filter((d) => !titles.has(d.title))

  const products = new Map(summary.data.products.map((p: any) => [p.id, p]))
  const rows = decisions.map((d: any) => {
    const p: any = products.get(d.product_id)
    const price = p && d.new_price_egp > 0 && d.new_price_egp >= (p.cost_egp ?? 0) ? Math.round(d.new_price_egp * 100) : null
    const change = price !== null && price !== Math.round(p.price_egp * 100)
    return {
      tenant_id: me.data.tenant_id, title: d.title, reason: d.reason, consequences: d.consequences, plan: d.plan,
      success_percent: Math.max(0, Math.min(100, d.success_percent)),
      product_id: change ? p.id : null,
      old_price: change ? Math.round(p.price_egp * 100) : null,
      new_price: change ? price : null,
    }
  })
  if (rows.length) {
    const saved = await supabase.from('decisions').insert(rows)
    if (saved.error) return reply({ error: saved.error.message }, 500)
  }
  return reply({ count: rows.length })
})
