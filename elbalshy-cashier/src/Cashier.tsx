import { useState } from 'react'
import { latin, loadStock, supabase, type Item, type Label } from './lib'

type Line = Item & { count: number }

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
  for (const key of ['tenant', 'stock', 'queue', 'offers']) localStorage.removeItem(key)
  localStorage.setItem('db', import.meta.env.VITE_SUPABASE_URL)
}

const read = <T,>(key: string, empty: T): T => JSON.parse(localStorage.getItem(key) ?? 'null') ?? empty
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value))
export const queue = () => read<Sale[]>('queue', [])

export function available(): Item[] {
  const waiting = queue().flatMap((s) => s.lines)
  return read<Item[]>('stock', []).map((i) => ({
    ...i, qty: i.qty - waiting.reduce((n, l) => n + (l.key === i.key ? l.count : 0), 0),
  }))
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
  write('stock', await loadStock(supabase))
  const offers = await supabase.from('campaigns').select('category, percent, starts_at, ends_at')
    .eq('kind', 'offer').gt('ends_at', new Date().toISOString())
  if (offers.error) throw new Error(offers.error.message)
  write('offers', offers.data)
}

type Offer = { category: string | null; percent: number; starts_at: string; ends_at: string }

// أكبر خصم شغال على قسم الصنف، ومحفوظ على الجهاز عشان يشتغل من غير نت
function discount(item: Item) {
  const now = Date.now()
  return Math.max(0, ...read<Offer[]>('offers', [])
    .filter((o) => Date.parse(o.starts_at) <= now && now < Date.parse(o.ends_at) && (!o.category || o.category === item.category))
    .map((o) => o.percent))
}
const priceOf = (item: Item) => Math.round(item.price * (100 - discount(item)) / 100)

let running: Promise<void> | null = null
export const sync = () => (running ??= run().finally(() => { running = null }))



function Invoice({ sale }: { sale: Sale }) {
  return (
    <div className="invoice">
      <h2>Elbalshy</h2>
      <p>فاتورة رقم <bdi dir="ltr">{sale.invoice_no}</bdi></p>
      <p>{new Date(sale.created_at).toLocaleString('en-GB')}</p>
      {sale.customer && <p>العميل: {sale.customer.name} {sale.customer.phone}</p>}
      <hr />
      {sale.lines.map((l) => (
        <p key={l.key}>{l.name}، مقاس {l.size} × {l.count} = {(l.price * l.count) / 100}</p>
      ))}
      <h3>الإجمالي: {sale.total / 100} جنيه</h3>
      <hr />
      <p>البضاعة المباعة ترد وتستبدل خلال ١٤ يوم، وخلال ٣٠ يوم لعيوب الصناعة</p>
      <p>{thanks[parseInt(sale.id.slice(0, 4), 16) % thanks.length]}</p>
    </div>
  )
}

type Props = {
  items: Item[]; waiting: number; status: string; refresh: () => void
  print: (node: React.ReactNode) => void; printLabels: (labels: Label[]) => void
}

export default function Cashier({ items, waiting, status, refresh, print, printLabels }: Props) {
  const [cart, setCart] = useState<Line[]>([])
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [invoice, setInvoice] = useState<Sale | null>(null)
  const [number, setNumber] = useState('')
  const [reason, setReason] = useState('')
  const [sold, setSold] = useState<Sold[]>([])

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
    setCart(line ? cart.map((l) => (l === line ? { ...l, count: l.count + 1 } : l)) : [...cart, { ...item, price: priceOf(item), count: 1,
      name: discount(item) ? `${item.name} (خصم ${discount(item)}%)` : item.name }])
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
    print(<Invoice sale={sale} />)
    refresh()
  }

  const total = cart.reduce((n, l) => n + l.price * l.count, 0)
  const digits = latin(code)
  const found = items.filter((i) => i.qty > 0 && digits !== '' && i.code === Number(digits))
  return (
    <div className="pos">
      <section>
        <input autoFocus inputMode="numeric" maxLength={5} placeholder="كود الصنف" value={code}
          onChange={(e) => setCode(e.target.value.trim())}
          onFocus={(e) => e.target.select()} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.select()} />
        {code !== '' && !found.length && <p>مفيش بضاعة متاحة بالكود ده</p>}
        {found.length > 0 && (
          <h2>{found[0].name}، {priceOf(found[0]) / 100} جنيه
            {discount(found[0]) > 0 && ` (بعد خصم ${discount(found[0])}% من ${found[0].price / 100})`}</h2>
        )}
        <div className="grid">
          {found.map((i) => (
            <button key={i.key} onClick={() => add(i)}>مقاس {i.size} (متاح {i.qty})</button>
          ))}
        </div>
        {found.length > 0 && (
          <div className="grid">
            {found.map((i) => (
              <button key={i.key} onClick={() => printLabels([{ name: i.name, size: i.size, code: i.code, price: i.price, count: i.qty }])}>
                طباعة {i.qty} باركود مقاس {i.size}
              </button>
            ))}
          </div>
        )}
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
        {invoice && <button onClick={() => print(<Invoice sale={invoice} />)}>طباعة فاتورة {invoice.invoice_no}</button>}
      </aside>
    </div>
  )
}
