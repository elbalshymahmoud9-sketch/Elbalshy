import { useEffect, useState } from 'react'
import { money, supabase, type Item } from '../lib'

export default function Home({ items, status }: { items: Item[]; status: string }) {
  const [today, setToday] = useState<{ total: number }[] | null>(null)
  useEffect(() => {
    supabase.from('sales').select('total').is('voided_at', null)
      .gte('created_at', new Date(new Date().setHours(0, 0, 0, 0)).toISOString())
      .then(({ data }) => setToday(data))
  }, [])

  return (
    <div className="page">
      <h1>Elbalshy</h1>
      <p className="muted">{status}</p>
      <div className="card">
        <p className="muted">مبيعات النهارده</p>
        <h1>{today ? `${money(today.reduce((n, s) => n + s.total, 0))} جنيه` : 'محتاج إنترنت'}</h1>
        <p className="muted">{today?.length ?? 0} فاتورة</p>
      </div>
      <div className="card">
        <p>مقاسات ناقصة: {items.filter((i) => i.qty <= 2).length}</p>
        <p>قطع في المخزن: {items.reduce((n, i) => n + i.qty, 0)}</p>
      </div>
    </div>
  )
}
