import { createClient } from '@supabase/supabase-js'
import { useEffect, useState, type FormEvent } from 'react'

const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY)

type Item = { key: string; productId: string; size: string; name: string; price: number; qty: number }
type Line = Item & { count: number }

async function all(table: string, order: string[]) {
  const rows: any[] = []
  for (let from = 0; ; from += 500) {
    let q = supabase.from(table).select('*')
    for (const column of order) q = q.order(column)
    const { data, error } = await q.range(from, from + 499)
    if (error) throw new Error(error.message)
    rows.push(...data)
    if (data.length < 500) return rows
  }
}

async function loadStock(): Promise<Item[]> {
  const [products, receipts, received, sales, sold] = await Promise.all([
    all('products', ['id']), all('receipts', ['id']), all('receipt_lines', ['receipt_id', 'size']),
    all('sales', ['id']), all('sale_lines', ['sale_id', 'product_id', 'size']),
  ])
  const receipt = new Map(receipts.filter((r) => !r.voided_at).map((r) => [r.id, r.product_id]))
  const sale = new Set(sales.filter((s) => !s.voided_at).map((s) => s.id))
  const qty = new Map<string, number>()
  const move = (key: string, n: number) => qty.set(key, (qty.get(key) ?? 0) + n)
  for (const l of received) if (receipt.has(l.receipt_id)) move(`${receipt.get(l.receipt_id)}|${l.size}`, l.qty)
  for (const l of sold) if (sale.has(l.sale_id)) move(`${l.product_id}|${l.size}`, -l.qty)
  const product = new Map(products.map((p) => [p.id, p]))
  return [...qty].filter(([, n]) => n > 0).map(([key, n]) => {
    const [productId, size] = key.split('|')
    const p = product.get(productId)
    return { key, productId, size, name: `${p.model} - ${p.color}`, price: p.price, qty: n }
  }).sort((a, b) => a.name.localeCompare(b.name) || Number(a.size) - Number(b.size))
}

async function saveSale(cart: Line[]) {
  const fresh = await loadStock()
  for (const l of cart)
    if ((fresh.find((i) => i.key === l.key)?.qty ?? 0) < l.count)
      throw new Error(`${l.name} مقاس ${l.size}: الكمية مش كفاية`)
  const me = await supabase.from('members').select('tenant_id').single()
  if (me.error) throw new Error(me.error.message)
  const tenant_id = me.data.tenant_id
  const id = crypto.randomUUID()
  const total = cart.reduce((n, l) => n + l.price * l.count, 0)
  const head = await supabase.from('sales').insert({ id, tenant_id, total, created_at: new Date().toISOString() })
  if (head.error) throw new Error(head.error.message)
  const lines = await supabase.from('sale_lines').insert(cart.map((l) => ({
    tenant_id, sale_id: id, product_id: l.productId, size: l.size, qty: l.count, price: l.price })))
  if (lines.error) {
    await supabase.from('sales').update({ voided_at: new Date().toISOString() }).eq('id', id)
    throw new Error(lines.error.message)
  }
}

export default function App() {
  const [signedIn, setSignedIn] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [cart, setCart] = useState<Line[]>([])
  const [search, setSearch] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = () => loadStock().then(setItems).catch((e) => setMessage(e.message))

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_, session) => setSignedIn(!!session))
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => { if (signedIn) refresh() }, [signedIn])

  async function login(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setMessage(error ? error.message : '')
  }

  function add(item: Item) {
    if (busy) return
    const line = cart.find((l) => l.key === item.key)
    if ((line?.count ?? 0) >= item.qty) return setMessage('مفيش كمية كفاية')
    setMessage('')
    setCart(line ? cart.map((l) => (l === line ? { ...l, count: l.count + 1 } : l)) : [...cart, { ...item, count: 1 }])
  }

  const remove = (line: Line) => !busy &&
    setCart(cart.map((l) => (l === line ? { ...l, count: l.count - 1 } : l)).filter((l) => l.count > 0))

  async function sell() {
    setBusy(true)
    try {
      await saveSale(cart)
      setCart([])
      setMessage('تم البيع ✅')
      await refresh()
    } catch (e) {
      setMessage('البيع متسجلش: ' + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!signedIn)
    return (
      <form className="login" onSubmit={login}>
        <h1>Elbalshy - الكاشير</h1>
        <input type="email" placeholder="الإيميل" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input type="password" placeholder="كلمة المرور" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button>دخول</button>
        <p>{message}</p>
      </form>
    )

  const total = cart.reduce((n, l) => n + l.price * l.count, 0)
  return (
    <main>
      <section>
        <input placeholder="ابحث بالموديل أو اللون" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button onClick={refresh}>تحديث</button>
        <div className="grid">
          {items.filter((i) => i.name.toLowerCase().includes(search.trim().toLowerCase())).map((i) => (
            <button key={i.key} onClick={() => add(i)}>
              {i.name}<br />مقاس {i.size} (متاح {i.qty})<br />{i.price / 100} جنيه
            </button>
          ))}
        </div>
      </section>
      <aside>
        <h2>الفاتورة</h2>
        {cart.map((l) => (
          <p key={l.key} onClick={() => remove(l)}>
            {l.name}، مقاس {l.size} × {l.count} = {(l.price * l.count) / 100}
          </p>
        ))}
        <h2>الإجمالي: {total / 100} جنيه</h2>
        <button onClick={sell} disabled={busy || !cart.length}>تأكيد البيع</button>
        <p>{message}</p>
      </aside>
    </main>
  )
}
