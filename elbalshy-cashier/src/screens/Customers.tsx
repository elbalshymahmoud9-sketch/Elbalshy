import type { SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { all, latin } from '../lib'
import { messages, whatsappUrl } from '../whatsapp'

const AWAY_DAYS = 60

export default function Customers({ client }: { client: SupabaseClient }) {
  const [list, setList] = useState<any[]>([])
  const [reasons, setReasons] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [message, setMessage] = useState('جاري التحميل...')

  useEffect(() => {
    Promise.all([all(client, 'customers', ['id']), all(client, 'returns', ['id'])])
      .then(([customers, returned]) => {
        setList(customers.sort((a, b) => Date.parse(b.last_visit) - Date.parse(a.last_visit)))
        setReasons(returned)
        setMessage(customers.length ? '' : 'لسه مفيش عملاء')
      })
      .catch((e) => setMessage(e.message))
  }, [client])

  return (
    <div className="page">
      <h1>العملاء</h1>
      <input placeholder="ابحث بالكود أو الاسم أو التليفون" value={search} onChange={(e) => setSearch(e.target.value)} />
      <p className="muted">{message}</p>
      {list.filter((x) => `${x.code} ${x.name} ${x.phone}`.includes(latin(search))).map((x) => {
        const days = Math.floor((Date.now() - Date.parse(x.last_visit)) / 86400000)
        return (
          <div key={x.id} className="card">
            <h3>{x.name || 'بدون اسم'} - {x.code}</h3>
            <p className="muted">{x.phone}</p>
            <p>{x.visits >= 3 ? '⭐ عميل مميز، ' : ''}{x.visits} زيارة</p>
            {days > AWAY_DAYS && <p className="bad">بقاله {days} يوم ما زارش المحل</p>}
            {reasons.filter((r) => r.customer_id === x.id).map((r) => <p key={r.id} className="muted">رجّع: {r.reason}</p>)}
            {messages(x.name, reasons.some((r) => r.customer_id === x.id), days > AWAY_DAYS).map((m) => (
              <button key={m.label} className="ghost" onClick={() => window.open(whatsappUrl(x.phone, m.text))}>
                واتساب: {m.label}
              </button>
            ))}
          </div>
        )
      })}
    </div>
  )
}
