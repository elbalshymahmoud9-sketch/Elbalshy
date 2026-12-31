import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import { all, money, supabase } from '../lib'
import { buckets, periods, previousCutoff, totals, type Period } from '../periods'

type Sale = { id: string; total: number; created_at: number; invoice_no: string | null }

export default function Sales({ manager }: { manager: SupabaseClient | null }) {
  const [sales, setSales] = useState<Sale[]>([])
  const [period, setPeriod] = useState<Period>('day')
  const [message, setMessage] = useState('جاري التحميل...')

  const load = useCallback(async () => {
    try {
      const [list, returned] = await Promise.all([all(supabase, 'sales', ['id']), all(supabase, 'returns', ['id'])])
      const back = new Map<string, number>()
      for (const r of returned) back.set(r.sale_id, (back.get(r.sale_id) ?? 0) + r.refund)
      setSales(list.filter((s) => !s.voided_at).map((s) => ({
        id: s.id, invoice_no: s.invoice_no, total: s.total - (back.get(s.id) ?? 0), created_at: Date.parse(s.created_at),
      })).sort((a, b) => b.created_at - a.created_at))
      setMessage('')
    } catch {
      setMessage('محتاج إنترنت')
    }
  }, [])
  useEffect(() => { load() }, [load])

  const current = buckets(period)
  const shown = sales.filter((x) => x.created_at >= current[0].from && x.created_at < current.at(-1)!.to)
  const total = shown.reduce((n, x) => n + x.total, 0)
  const start = buckets(period, 1)[0].from, end = previousCutoff(period)
  const before = sales.reduce((n, x) => (x.created_at >= start && x.created_at < end ? n + x.total : n), 0)
  const change = before ? Math.round(((total - before) / before) * 100) : null
  const bars = totals(shown, current)
  const max = Math.max(...bars, 1)

  async function cancel(sale: Sale) {
    if (!manager || !confirm(`إلغاء الفاتورة ${sale.invoice_no ?? ''}؟`)) return
    const { error } = await manager.from('sales').update({ voided_at: new Date().toISOString() }).eq('id', sale.id)
    if (error) return setMessage(error.message)
    load()
  }

  return (
    <div className="page">
      <h1>المبيعات</h1>
      <div className="chips">
        {periods.map((p) => (
          <button key={p.key} className={period === p.key ? '' : 'ghost'} onClick={() => setPeriod(p.key)}>{p.label}</button>
        ))}
      </div>
      <p className="muted">{message}</p>
      <div className="card">
        <h1>{money(total)} جنيه</h1>
        <p className="muted">{shown.length} فاتورة</p>
        <h3 className={change !== null && change < 0 ? 'bad' : ''}>
          {change === null ? 'مفيش مبيعات قبلها للمقارنة'
            : `${change >= 0 ? '▲ نمو' : '▼ هبوط'} ${Math.abs(change)}% عن الفترة اللي قبلها`}
        </h3>
      </div>
      <div className="chart">
        {bars.map((value, i) => (
          <div key={current[i].from}>
            <i style={{ height: Math.round((value / max) * 140) }} title={`${money(value)} جنيه`} />
            <small>{current[i].label}</small>
          </div>
        ))}
      </div>
      {shown.slice(0, 50).map((x) => (
        <div key={x.id} className="card row">
          <b>{money(x.total)} جنيه</b>
          <span className="muted">{x.invoice_no} - {new Date(x.created_at).toLocaleString('en-GB')}</span>
          {manager && <button className="ghost" onClick={() => cancel(x)}>إلغاء</button>}
        </div>
      ))}
    </div>
  )
}
