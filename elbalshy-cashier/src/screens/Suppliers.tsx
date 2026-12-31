import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import { all, latin, money } from '../lib'

const labels = { payment: 'دفعة', old: 'رصيد قديم', visit: 'زيارة', goods: 'بضاعة' }
type Line = { id: string; supplier: string; kind: keyof typeof labels; amount: number; note: string; created_at: string }

const balance = (lines: Line[]) =>
  lines.reduce((n, l) => n + (l.kind === 'payment' ? -l.amount : l.kind === 'visit' ? 0 : l.amount), 0)

export default function Suppliers({ client }: { client: SupabaseClient }) {
  const [lines, setLines] = useState<Line[]>([])
  const [name, setName] = useState('')
  const [open, setOpen] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    try {
      const [entries, receipts, received, products] = await Promise.all([
        all(client, 'supplier_entries', ['id']), all(client, 'receipts', ['id']),
        all(client, 'receipt_lines', ['receipt_id', 'size']), all(client, 'products', ['id']),
      ])
      const goods = receipts.filter((r) => !r.voided_at && r.supplier).map((r) => {
        const qty = received.filter((l) => l.receipt_id === r.id).reduce((n, l) => n + l.qty, 0)
        const p = products.find((x) => x.id === r.product_id)
        return { id: r.id, supplier: r.supplier, kind: 'goods' as const, amount: r.cost * qty,
          note: `${p?.model} - ${p?.color}، ${qty} قطعة`, created_at: r.created_at }
      })
      setLines([...entries.filter((e) => !e.voided_at), ...goods]
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)))
    } catch (e) {
      setMessage((e as Error).message)
    }
  }, [client])
  useEffect(() => { load() }, [load])

  async function add(kind: 'payment' | 'old' | 'visit') {
    const value = kind === 'visit' ? 0 : Math.round(Number(latin(amount)) * 100)
    if (kind !== 'visit' && !(value > 0)) return setMessage('اكتب المبلغ')
    const me = await client.from('members').select('tenant_id').single()
    const { error } = me.error ? me : await client.from('supplier_entries').insert({
      id: crypto.randomUUID(), tenant_id: me.data.tenant_id, supplier: open, kind, amount: value,
      note: note.trim(), from_drawer: kind === 'payment' && drawer })
    if (error) return setMessage(error.message)
    setAmount(''); setNote(''); setDrawer(false); setMessage('اتسجلت ✅')
    load()
  }

  const names = [...new Set(lines.map((l) => l.supplier))]

  if (!open)
    return (
      <div className="page">
        <h1>الموردين</h1>
        <input placeholder="اسم مورد" value={name} onChange={(e) => setName(e.target.value)} />
        <button onClick={() => name.trim() && setOpen(name.trim())}>فتح ملف المورد</button>
        <p>{message}</p>
        {names.map((n) => (
          <div key={n} className="card click" onClick={() => setOpen(n)}>
            <h3>{n}</h3>
            <p className="muted">المتبقي: {money(balance(lines.filter((l) => l.supplier === n)))} جنيه</p>
          </div>
        ))}
      </div>
    )

  const mine = lines.filter((l) => l.supplier === open)
  return (
    <div className="page">
      <button className="ghost" onClick={() => { setOpen(''); setMessage('') }}>رجوع</button>
      <h1>{open}</h1>
      <h2>المتبقي: {money(balance(mine))} جنيه</h2>
      <input placeholder="المبلغ" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <input placeholder="ملاحظة" value={note} onChange={(e) => setNote(e.target.value)} />
      <label><input type="checkbox" checked={drawer} onChange={(e) => setDrawer(e.target.checked)} /> الدفعة من درج المحل</label>
      <div>
        <button onClick={() => add('payment')}>تسجيل دفعة</button>
        <button onClick={() => add('visit')}>تسجيل زيارة</button>
        <button onClick={() => add('old')}>إضافة رصيد قديم عليّا</button>
      </div>
      <p>{message}</p>
      {mine.map((l) => (
        <div key={l.id} className="card">
          <b>{labels[l.kind]}{l.kind !== 'visit' && `: ${money(l.amount)} جنيه`}</b>
          <p className="muted">{l.note} {new Date(l.created_at).toLocaleDateString('en-GB')}</p>
        </div>
      ))}
    </div>
  )
}
