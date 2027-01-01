import type { SupabaseClient } from '@supabase/supabase-js'
import { useState, type FormEvent } from 'react'
import { latin, money, pieceCode, supabase, type Item, type Label } from '../lib'

const LOW = 2

type Props = { items: Item[]; manager: SupabaseClient | null; refresh: () => void; printLabels: (labels: Label[]) => void }

export default function Inventory({ items, manager, refresh, printLabels }: Props) {
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [message, setMessage] = useState('')
  const saved: string[] = JSON.parse(localStorage.getItem('categories') ?? '[]')

  const products = [...new Map(items.map((i) => [i.productId, i])).values()]
  const categories = [...new Set([...saved, ...products.map((p) => p.category)])].map((name) => ({
    name, qty: items.filter((i) => i.category === name).reduce((n, i) => n + i.qty, 0),
  }))
  const max = Math.max(...categories.map((c) => c.qty), 1)
  const low = items.filter((i) => i.qty <= LOW)
  const term = latin(search)
  const shown = products.filter((p) => `${p.code} ${p.name} ${p.category}`.includes(term))

  async function category(name: string, remove = false) {
    if (!manager || !name) return
    if (remove && !confirm(`تشيل قسم ${name} من القائمة؟ الأصناف اللي فيه هتفضل زي ما هي`)) return
    const me = await manager.from('members').select('tenant_id').single()
    const { error } = me.error ? me : remove
      ? await manager.from('categories').delete().eq('tenant_id', me.data.tenant_id).eq('name', name)
      : await manager.from('categories').insert({ tenant_id: me.data.tenant_id, name })
    setMessage(error ? 'متحفظش، اتأكد من الإنترنت وإن القسم مش موجود' : '')
    if (!error) setNewCategory('')
    refresh()
  }

  return (
    <div className="page">
      <h1>المخزون</h1>
      <button onClick={() => setAdding(!adding)}>{adding ? 'قفل الإضافة' : 'إضافة بضاعة'}</button>
      {adding && <AddStock client={manager ?? supabase} categories={saved} refresh={refresh} printLabels={printLabels} />}
      {manager
        ? (
          <form className="row" onSubmit={(e) => { e.preventDefault(); category(newCategory.trim()) }}>
            <input placeholder="قسم جديد" maxLength={40} value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
            <button>إضافة قسم</button>
          </form>
        )
        : <p className="muted">لإضافة أو حذف الأقسام دوس "دخول المدير"</p>}
      <p className="bad">{message}</p>
      <input placeholder="ابحث بالكود أو الموديل" value={search} onChange={(e) => setSearch(e.target.value)} />
      {categories.map((c) => {
        const models = shown.filter((p) => p.category === c.name)
        const expanded = open === c.name || !!term
        if (term && !models.length) return null
        return (
          <div key={c.name}>
            <div className="card click" onClick={() => setOpen(open === c.name ? '' : c.name)}>
              <div className="row">
                <b>{expanded ? '▼' : '◀'} {c.name}</b>
                <span>{models.length} موديل، {c.qty} قطعة</span>
                {manager && saved.includes(c.name) && (
                  <button className="ghost" onClick={(e) => { e.stopPropagation(); category(c.name, true) }}>حذف القسم</button>
                )}
              </div>
              <div className="bar" style={{ width: `${Math.max(0, (c.qty / max) * 100)}%` }} />
            </div>
            {expanded && models.map((p) => {
              const sizes = items.filter((i) => i.productId === p.productId)
              return (
                <div key={p.productId} className="card">
                  <h3>{p.name} - كود {p.code}</h3>
                  <p className="muted">سعر البيع {money(p.price)} جنيه، الإجمالي {sizes.reduce((n, i) => n + i.qty, 0)} قطعة</p>
                  <table>
                    <thead><tr><th>المقاس</th><th>الموجود</th><th>كود القطعة</th></tr></thead>
                    <tbody>
                      {sizes.map((i) => <tr key={i.key}><td>{i.size}</td><td>{i.qty}</td><td>{pieceCode(i.code, i.size)}</td></tr>)}
                    </tbody>
                  </table>
                  <button className="ghost" onClick={() => printLabels(sizes.filter((i) => i.qty > 0).map((i) => (
                    { name: i.name, size: i.size, code: i.code, price: i.price, count: i.qty })))}>طباعة الباركود</button>
                </div>
              )
            })}
          </div>
        )
      })}
      {low.length > 0 && (
        <div className="card">
          <h3 className="bad">تحذير النواقص ({low.length})</h3>
          {low.map((i) => <p key={i.key}>{i.name}، مقاس {i.size}: {i.qty <= 0 ? 'خلص' : `فاضل ${i.qty}`}</p>)}
        </div>
      )}
    </div>
  )
}

const empty = { code: '', supplier: '', category: '', model: '', color: '', cost: '', price: '' }
const noRows = [{ size: '', qty: '' }]

function AddStock({ client, categories, refresh, printLabels }: { client: SupabaseClient; categories: string[]; refresh: () => void; printLabels: (l: Label[]) => void }) {
  const [old, setOld] = useState(false)
  const [f, setF] = useState(empty)
  const [rows, setRows] = useState(noRows)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const input = (key: keyof typeof empty, label: string) => (
    <input placeholder={label} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
  )
  const setRow = (index: number, key: 'size' | 'qty', value: string) =>
    setRows(rows.map((r, i) => (i === index ? { ...r, [key]: value } : r)))

  async function save(e: FormEvent) {
    e.preventDefault()
    const lines = rows.map((r) => ({ size: latin(r.size), qty: latin(r.qty) })).filter((r) => r.size || r.qty)
    if (!lines.length || lines.some((l) => !/^\d{2}$/.test(l.size) || !/^[1-9]\d{0,3}$/.test(l.qty)))
      return setMessage('راجع المقاسات والكميات')
    const code = Number(latin(f.code))
    if (old && !code) return setMessage('اكتب كود الصنف')
    const cents = (v: string) => Math.round(Number(latin(v)) * 100)
    setBusy(true)
    const { data, error } = await client.rpc('manager_add_stock', {
      p_code: old ? code : null, p_supplier: f.supplier, p_category: f.category || categories[0] || '', p_model: f.model, p_color: f.color,
      p_cost: old ? null : cents(f.cost) || null, p_price: old ? null : cents(f.price) || null,
      p_lines: lines.map((l) => ({ size: l.size, qty: Number(l.qty) })),
    })
    setBusy(false)
    if (error) return setMessage(error.message)
    setMessage(`اتسجلت ✅ ${data.name}، كود ${data.code}`)
    setF(empty)
    setRows(noRows)
    refresh()
    printLabels(lines.map((l) => ({ name: data.name, size: l.size, code: data.code, price: data.price, count: Number(l.qty) })))
  }

  return (
    <form className="card" onSubmit={save}>
      <label><input type="checkbox" checked={old} onChange={(e) => setOld(e.target.checked)} /> مخزون قديم؟ (صنف متسجل قبل كده)</label>
      {old ? (
        <>
          {input('code', 'كود الصنف')}
          {input('supplier', 'المورد (سيبه فاضي لو مش هتتحسب على حد)')}
        </>
      ) : (
        <>
          {input('supplier', 'المورد')}
          <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          {input('model', 'الموديل')}
          {input('color', 'اللون')}
          {input('cost', 'سعر شراء القطعة')}
          {input('price', 'سعر بيع القطعة')}
        </>
      )}
      {rows.map((r, i) => (
        <div key={i}>
          <input placeholder="المقاس" value={r.size} onChange={(e) => setRow(i, 'size', e.target.value)} />
          <input placeholder="الكمية" value={r.qty} onChange={(e) => setRow(i, 'qty', e.target.value)} />
        </div>
      ))}
      <button type="button" className="ghost" onClick={() => setRows([...rows, { size: '', qty: '' }])}>+ مقاس تاني</button>
      <button disabled={busy}>حفظ وطباعة الباركود</button>
      <p>{message}</p>
    </form>
  )
}
