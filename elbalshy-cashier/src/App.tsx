import { createClient } from '@supabase/supabase-js'
import JsBarcode from 'jsbarcode'
import AddStock, { type Label } from './AddStock'
import { useCallback, useEffect, useState, type FormEvent } from 'react'

const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY)

type Item = { key: string; productId: string; size: string; name: string; price: number; qty: number; code: number }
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
  const [products, receipts, received, sales, sold, returned] = await Promise.all([
    all('products', ['id']), all('receipts', ['id']), all('receipt_lines', ['receipt_id', 'size']),
    all('sales', ['id']), all('sale_lines', ['sale_id', 'product_id', 'size']),
    all('returns', ['id']),
  ])
  const receipt = new Map(receipts.filter((r) => !r.voided_at).map((r) => [r.id, r.product_id]))
  const sale = new Set(sales.filter((s) => !s.voided_at).map((s) => s.id))
  const qty = new Map<string, number>()
  const move = (key: string, n: number) => qty.set(key, (qty.get(key) ?? 0) + n)
  for (const l of received) if (receipt.has(l.receipt_id)) move(`${receipt.get(l.receipt_id)}|${l.size}`, l.qty)
  for (const l of sold) if (sale.has(l.sale_id)) move(`${l.product_id}|${l.size}`, -l.qty)
  for (const r of returned) if (sale.has(r.sale_id)) move(`${r.product_id}|${r.size}`, r.qty)
  const product = new Map(products.map((p) => [p.id, p]))
  return [...qty].filter(([, n]) => n > 0).map(([key, n]) => {
    const [productId, size] = key.split('|')
    const p = product.get(productId)
    return { key, productId, size, code: p.code, name: `${p.model} - ${p.color}`, price: p.price, qty: n }
  }).sort((a, b) => a.name.localeCompare(b.name) || Number(a.size) - Number(b.size))
}

type Sold = { product_id: string; size: string; qty: number; name: string }
type Customer = { name: string; phone: string }
type Sale = { id: string; tenant_id: string; created_at: string; total: number; invoice_no: string; lines: Line[]; customer?: Customer }

// رسائل شكر جاهزة، بتتغير مع كل فاتورة
const thanks = [
  'شكرًا لزيارتك، نورتنا ومستنيينك دايمًا',
  'مبروك عليك، يا رب تتبسط بيها وتشوفنا تاني قريب',
  'سعدنا بزيارتك، ثقتك فينا تهمنا',
]

// لو قاعدة البيانات اتغيرت، امسح النسخة المحلية القديمة
if (localStorage.getItem('db') !== import.meta.env.VITE_SUPABASE_URL) {
  for (const key of ['tenant', 'stock', 'queue']) localStorage.removeItem(key)
  localStorage.setItem('db', import.meta.env.VITE_SUPABASE_URL)
}

const read = <T,>(key: string, empty: T): T => JSON.parse(localStorage.getItem(key) ?? 'null') ?? empty
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value))
const queue = () => read<Sale[]>('queue', [])

function available(): Item[] {
  const waiting = queue().flatMap((s) => s.lines)
  return read<Item[]>('stock', []).map((i) => ({
    ...i, qty: i.qty - waiting.reduce((n, l) => n + (l.key === i.key ? l.count : 0), 0),
  })).filter((i) => i.qty > 0)
}

async function upload(sale: Sale) {
  const { lines, customer, ...head } = sale
  const first = await supabase.from('sales').upsert(head, { onConflict: 'id', ignoreDuplicates: true })
  if (first.error) throw new Error(first.error.message)
  const second = await supabase.from('sale_lines').upsert(lines.map((l) => ({
    tenant_id: head.tenant_id, sale_id: head.id, product_id: l.productId, size: l.size, qty: l.count, price: l.price })),
    { onConflict: 'sale_id,product_id,size', ignoreDuplicates: true })
  if (second.error) throw new Error(second.error.message)
  if (customer?.phone) {
    const third = await supabase.rpc('record_sale_customer', { p_sale: head.id, p_name: customer.name, p_phone: customer.phone })
    if (third.error) throw new Error(third.error.message)
  }
  write('stock', read<Item[]>('stock', []).map((i) => ({
    ...i, qty: i.qty - (lines.find((l) => l.key === i.key)?.count ?? 0) })))
  write('queue', queue().filter((s) => s.id !== head.id))
}

async function run() {
  for (const sale of queue()) await upload(sale)
  const me = await supabase.from('members').select('tenant_id').single()
  if (me.error) throw new Error(me.error.message)
  write('tenant', me.data.tenant_id)
  write('stock', await loadStock())
}

let running: Promise<void> | null = null
const sync = () => (running ??= run().finally(() => { running = null }))

const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))

function Barcode({ code }: { code: number }) {
  const ref = useCallback((node: SVGSVGElement | null) => {
    if (node) JsBarcode(node, String(code), { format: 'CODE128', height: 40, width: 2, fontSize: 14, margin: 4 })
  }, [code])
  return <svg ref={ref} />
}

export default function App() {
  const [signedIn, setSignedIn] = useState(() => !!localStorage.getItem('tenant'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [items, setItems] = useState<Item[]>(available)
  const [cart, setCart] = useState<Line[]>([])
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [waiting, setWaiting] = useState(() => queue().length)
  const [status, setStatus] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [invoice, setInvoice] = useState<Sale | null>(null)
  const [number, setNumber] = useState('')
  const [labels, setLabels] = useState<Label[] | null>(null)
  const [reason, setReason] = useState('')
  const [sold, setSold] = useState<Sold[]>([])

  const show = () => { setItems(available()); setWaiting(queue().length) }
  const refresh = () => sync()
    .then(() => setStatus('متصل ✅'))
    .catch((e) => setStatus('مفيش مزامنة: ' + e.message))
    .finally(show)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) setSignedIn(true)
      else if (event === 'SIGNED_OUT') setSignedIn(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!signedIn) return
    refresh()
    const timer = setInterval(refresh, 30000)
    window.addEventListener('online', refresh)
    return () => { clearInterval(timer); window.removeEventListener('online', refresh) }
  }, [signedIn])

  useEffect(() => {
    if (!labels) return
    window.print()
    setLabels(null)
  }, [labels])

  async function login(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setMessage(error ? error.message : '')
  }

  async function findInvoice() {
    const found = await supabase.from('sales').select('id, invoice_no').eq('invoice_no', latin(number).trim().toUpperCase())
      .is('voided_at', null).maybeSingle()
    if (found.error || !found.data) { setSold([]); return setMessage(found.error ? 'المرتجع محتاج إنترنت' : 'مفيش فاتورة بالرقم ده') }
    const lines = await supabase.from('sale_lines').select('product_id, size, qty, products(model, color)').eq('sale_id', found.data.id)
    if (lines.error) return setMessage(lines.error.message)
    setMessage('')
    setSold(lines.data.map((l: any) => ({ product_id: l.product_id, size: l.size, qty: l.qty, name: `${l.products.model} - ${l.products.color}` })))
  }

  async function giveBack(line: Sold, defect: boolean) {
    const { data, error } = await supabase.rpc('record_return', { p_invoice: latin(number), p_product: line.product_id,
      p_size: line.size, p_qty: 1, p_reason: reason, p_defect: defect })
    if (error) return setMessage(error.message)
    setMessage(`تم المرتجع، رجّع للعميل ${data / 100} جنيه`)
    setSold([])
    setReason('')
    refresh()
  }

  function add(item: Item) {
    const line = cart.find((l) => l.key === item.key)
    if ((line?.count ?? 0) >= item.qty) return setMessage('مفيش كمية كفاية')
    setMessage('')
    setCart(line ? cart.map((l) => (l === line ? { ...l, count: l.count + 1 } : l)) : [...cart, { ...item, count: 1 }])
  }

  const remove = (line: Line) =>
    setCart(cart.map((l) => (l === line ? { ...l, count: l.count - 1 } : l)).filter((l) => l.count > 0))

  function sell() {
    const tenant_id = read('tenant', '')
    if (!tenant_id) return setMessage('لازم تتصل بالنت مرة واحدة الأول')
    const now = available()
    const short = cart.find((l) => (now.find((i) => i.key === l.key)?.qty ?? 0) < l.count)
    if (short) return setMessage(`${short.name} مقاس ${short.size}: الكمية مش كفاية`)
    const total = cart.reduce((n, l) => n + l.price * l.count, 0)
    const mobile = latin(phone).replace(/\D/g, '')
    if (phone.trim() && mobile.length < 10) return setMessage('رقم التليفون ناقص')
    const now_ = new Date(), two = (n: number) => String(n).padStart(2, '0')
    const id = crypto.randomUUID()
    const sale: Sale = {
      id, tenant_id, created_at: now_.toISOString(), total, lines: cart,
      invoice_no: `${String(now_.getFullYear()).slice(2)}${two(now_.getMonth() + 1)}${two(now_.getDate())}-${id.slice(0, 4).toUpperCase()}`,
      customer: mobile ? { name: name.trim(), phone: mobile } : undefined,
    }
    write('queue', [...queue(), sale])
    setInvoice(sale)
    setCart([])
    setName('')
    setPhone('')
    setMessage('تم البيع ✅')
    show()
    refresh()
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
  const digits = latin(code)
  const found = items.filter((i) => digits !== '' && i.code === Number(digits))
  return (
    <main>
      <section>
        <input autoFocus inputMode="numeric" maxLength={5} placeholder="كود الصنف" value={code}
          onChange={(e) => setCode(e.target.value.trim())}
          onFocus={(e) => e.target.select()} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.select()} />
        <button onClick={refresh}>تحديث</button>
        {code !== '' && !found.length && <p>مفيش بضاعة متاحة بالكود ده</p>}
        {found.length > 0 && <h2>{found[0].name}، {found[0].price / 100} جنيه</h2>}
        <div className="grid">
          {found.map((i) => (
            <button key={i.key} onClick={() => add(i)}>مقاس {i.size} (متاح {i.qty})</button>
          ))}
        </div>
        {found.length > 0 && (
          <div className="grid">
            {found.map((i) => (
              <button key={i.key} onClick={() => setLabels([{ name: i.name, size: i.size, code: i.code, price: i.price, count: i.qty }])}>
                طباعة {i.qty} باركود مقاس {i.size}
              </button>
            ))}
          </div>
        )}
        <AddStock supabase={supabase} onSaved={(list) => { setLabels(list); refresh() }} />
        <h2>مرتجع</h2>
        <input placeholder="رقم الفاتورة" value={number} onChange={(e) => setNumber(e.target.value)} />
        <button onClick={findInvoice}>بحث</button>
        {sold.length > 0 && <input placeholder="سبب الاسترجاع" value={reason} onChange={(e) => setReason(e.target.value)} />}
        {sold.map((l) => (
          <p key={l.product_id + l.size}>
            {l.name}، مقاس {l.size} (اتباع {l.qty}){' '}
            <button onClick={() => giveBack(l, false)}>رجّع قطعة</button>{' '}
            <button onClick={() => giveBack(l, true)}>عيب صناعة</button>
          </p>
        ))}
      </section>
      <aside>
        <h2>الفاتورة</h2>
        {cart.map((l) => (
          <p key={l.key} onClick={() => remove(l)}>
            {l.name}، مقاس {l.size} × {l.count} = {(l.price * l.count) / 100}
          </p>
        ))}
        <h2>الإجمالي: {total / 100} جنيه</h2>
        <input placeholder="اسم العميل" value={name} onChange={(e) => setName(e.target.value)} />
        <input inputMode="tel" placeholder="تليفون العميل" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <button onClick={sell} disabled={!cart.length}>تأكيد البيع</button>
        <p>{message}</p>
        <p>{status}</p>
        {waiting > 0 && <p>فواتير مستنية الرفع: {waiting}</p>}
        {invoice && <button onClick={() => window.print()}>طباعة فاتورة {invoice.invoice_no}</button>}
      </aside>
      {labels && (
        <div className="invoice" dir="rtl">
          {labels.flatMap((l) => Array.from({ length: l.count }, (_, i) => (
            <div key={`${l.size}-${i}`} className="label">
              <div>{l.name}، مقاس {l.size}</div>
              <Barcode code={l.code} />
              <div>{l.price / 100} جنيه</div>
            </div>
          )))}
        </div>
      )}
      {invoice && !labels && (
        <div className="invoice" dir="rtl">
          <h2>Elbalshy</h2>
          <p>فاتورة رقم {invoice.invoice_no}</p>
          <p>{new Date(invoice.created_at).toLocaleString('en-GB')}</p>
          {invoice.customer && <p>العميل: {invoice.customer.name} {invoice.customer.phone}</p>}
          <hr />
          {invoice.lines.map((l) => (
            <p key={l.key}>{l.name}، مقاس {l.size} × {l.count} = {(l.price * l.count) / 100}</p>
          ))}
          <h3>الإجمالي: {invoice.total / 100} جنيه</h3>
          <hr />
          <p>البضاعة المباعة ترد وتستبدل خلال ١٤ يوم، وخلال ٣٠ يوم لعيوب الصناعة</p>
          <p>{thanks[parseInt(invoice.id.slice(0, 4), 16) % thanks.length]}</p>
        </div>
      )}
    </main>
  )
}
