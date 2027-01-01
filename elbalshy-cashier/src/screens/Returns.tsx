import type { SupabaseClient } from '@supabase/supabase-js'
import { useState, type FormEvent } from 'react'
import { latin, money } from '../lib'

type Line = { product_id: string; size: string; qty: number; price: number; name: string; back: number; pick: number; defect: boolean }
type Invoice = { number: string; date: string; lines: Line[] }

export default function Returns({ client, refresh }: { client: SupabaseClient; refresh: () => void }) {
  const [number, setNumber] = useState('')
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function find(value: string) {
    const wanted = latin(value).toUpperCase()
    const sale = await client.from('sales').select('id, invoice_no, created_at').eq('invoice_no', wanted).is('voided_at', null).maybeSingle()
    if (sale.error || !sale.data) {
      setInvoice(null)
      return setMessage(sale.error ? 'المرتجع محتاج إنترنت' : 'مفيش فاتورة بالرقم ده (لو لسه متباعة، استنى المزامنة)')
    }
    const [lines, returned] = await Promise.all([
      client.from('sale_lines').select('product_id, size, qty, price, products(model, color)').eq('sale_id', sale.data.id),
      client.from('returns').select('product_id, size, qty').eq('sale_id', sale.data.id),
    ])
    if (lines.error || returned.error) return setMessage('المرتجع محتاج إنترنت')
    setInvoice({
      number: sale.data.invoice_no, date: sale.data.created_at,
      lines: lines.data.map((l: any) => ({
        product_id: l.product_id, size: l.size, qty: l.qty, price: l.price, name: `${l.products.model} - ${l.products.color}`,
        back: returned.data.filter((r) => r.product_id === l.product_id && r.size === l.size).reduce((n, r) => n + r.qty, 0),
        pick: 0, defect: false,
      })),
    })
    setMessage('')
  }

  const change = (index: number, patch: Partial<Line>) =>
    setInvoice(invoice && { ...invoice, lines: invoice.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) })
  const all = () => invoice && setInvoice({ ...invoice, lines: invoice.lines.map((l) => ({ ...l, pick: l.qty - l.back })) })

  const picked = invoice?.lines.filter((l) => l.pick > 0) ?? []
  const total = picked.reduce((n, l) => n + l.price * l.pick, 0)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!invoice || !picked.length) return setMessage('اختار هترجع إيه')
    if (!reason.trim()) return setMessage('اكتب سبب الاسترجاع')
    if (!confirm(`هترجع للعميل ${money(total)} جنيه. تأكيد؟`)) return
    setBusy(true)
    let refunded = 0, failed = ''
    for (const l of picked) {
      const { data, error } = await client.rpc('record_return', { p_invoice: invoice.number, p_product: l.product_id,
        p_size: l.size, p_qty: l.pick, p_reason: reason, p_defect: l.defect })
      if (error) { failed = error.message; break }
      refunded += data
    }
    await find(invoice.number)
    setBusy(false)
    setReason('')
    setMessage(`${refunded ? `تم المرتجع، رجّع للعميل ${money(refunded)} جنيه. ` : ''}${failed}`)
    refresh()
  }

  return (
    <div className="page">
      <h1>المرتجعات</h1>
      <form className="row" onSubmit={(e) => { e.preventDefault(); find(number) }}>
        <input autoFocus dir="ltr" placeholder="رقم الفاتورة" value={number} onChange={(e) => setNumber(e.target.value)} />
        <button>بحث</button>
      </form>
      {invoice && (
        <form className="card" onSubmit={submit}>
          <h3>فاتورة <bdi dir="ltr">{invoice.number}</bdi></h3>
          <p className="muted">{new Date(invoice.date).toLocaleString('en-GB')}</p>
          <button type="button" className="ghost" onClick={all}>كل الفاتورة</button>
          {invoice.lines.map((l, i) => (
            <div key={l.product_id + l.size} className="row">
              <span>{l.name}، مقاس {l.size}، {money(l.price)} جنيه (اتباع {l.qty}{l.back > 0 && `، رجع ${l.back}`})</span>
              <span>
                هيرجع:{' '}
                <select value={l.pick} disabled={l.qty === l.back} onChange={(e) => change(i, { pick: Number(e.target.value) })}>
                  {Array.from({ length: l.qty - l.back + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <label><input type="checkbox" checked={l.defect} onChange={(e) => change(i, { defect: e.target.checked })} /> عيب صناعة</label>
              </span>
            </div>
          ))}
          <input placeholder="سبب الاسترجاع" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button disabled={busy}>تأكيد المرتجع ({money(total)} جنيه)</button>
        </form>
      )}
      <p>{message}</p>
    </div>
  )
}
