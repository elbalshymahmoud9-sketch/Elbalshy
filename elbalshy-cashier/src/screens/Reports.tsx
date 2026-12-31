import type { SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'

type Product = { id: string; model: string; color: string; category: string; in_stock: number; sold_30d: number }

export default function Reports({ client }: { client: SupabaseClient }) {
  const [data, setData] = useState<any>(null)
  const [message, setMessage] = useState('جاري التحميل...')

  useEffect(() => {
    client.rpc('store_summary').then(({ data, error }) => {
      if (error) return setMessage(error.message)
      setData(data)
      setMessage('')
    })
  }, [client])

  if (!data) return <div className="page"><h1>التقارير</h1><p>{message}</p></div>

  const products: Product[] = data.products
  const categories = [...new Set(products.map((p) => p.category))].map((name) => {
    const list = products.filter((p) => p.category === name)
    return { name, sold: list.reduce((n, p) => n + p.sold_30d, 0), stock: list.reduce((n, p) => n + p.in_stock, 0) }
  }).sort((a, b) => b.sold - a.sold)
  const max = Math.max(...categories.map((c) => c.sold), 1)
  const top = products.filter((p) => p.sold_30d > 0).sort((a, b) => b.sold_30d - a.sold_30d).slice(0, 5)
  const slow = products.filter((p) => p.sold_30d === 0 && p.in_stock > 0).slice(0, 5)
  const sales = data.sales_egp
  const change = sales.previous_30_days
    ? Math.round(((sales.last_30_days - sales.previous_30_days) / sales.previous_30_days) * 100) : null

  return (
    <div className="page">
      <h1>التقارير</h1>
      <div className="card">
        <h2>آخر ٣٠ يوم: {sales.last_30_days} جنيه</h2>
        <p>{sales.invoices_30_days} فاتورة، آخر ٧ أيام: {sales.last_7_days} جنيه</p>
        <p>المرتجعات: {data.refunds_30_days_egp} جنيه</p>
        {change !== null && <h3>{change >= 0 ? '▲ نمو' : '▼ هبوط'} {Math.abs(change)}%</h3>}
      </div>
      <h3>نشاط الأقسام (قطع مباعة في ٣٠ يوم)</h3>
      {categories.map((c) => (
        <div key={c.name}>
          <p className="muted">{c.name}: اتباع {c.sold}، فاضل {c.stock}</p>
          <div className="bar" style={{ width: `${(c.sold / max) * 100}%` }} />
        </div>
      ))}
      {categories.length > 1 && <p>محتاج دعاية أكتر: {categories.at(-1)!.name}</p>}
      <div className="card">
        <h3>الأكثر مبيعًا</h3>
        {!top.length && <p className="muted">لسه مفيش مبيعات</p>}
        {top.map((p) => <p key={p.id}>{p.model} - {p.color}: {p.sold_30d}</p>)}
      </div>
      <div className="card">
        <h3>ما اتباعش في ٣٠ يوم</h3>
        {slow.map((p) => <p key={p.id}>{p.model} - {p.color}: فاضل {p.in_stock}</p>)}
      </div>
      <div className="card">
        <h3>العملاء: {data.customers.total}</h3>
        <p>رجعوا تاني: {data.customers.repeat}، غايبين: {data.customers.away_over_60_days}</p>
      </div>
    </div>
  )
}
