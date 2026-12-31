import type { SupabaseClient } from '@supabase/supabase-js'
import { useState, type FormEvent } from 'react'

export type Label = { name: string; size: string; code: number; price: number; count: number }

const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').trim()
const empty = { supplier: '', category: 'رجالي', model: '', color: '', cost: '', price: '', sizes: '' }

export default function AddStock({ supabase, onSaved }: { supabase: SupabaseClient; onSaved: (labels: Label[]) => void }) {
  const [open, setOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [f, setF] = useState(empty)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState<Label[]>([])

  const input = (key: keyof typeof empty, label: string) => (
    <input placeholder={label} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
  )

  async function save(e: FormEvent) {
    e.preventDefault()
    // المقاسات بالشكل ده: 40=2 41=3
    const parts = latin(f.sizes).split(/[\s,،]+/).filter(Boolean)
    const lines = parts.map((p) => /^(\d{2})=([1-9]\d{0,3})$/.exec(p))
    if (!lines.length || lines.some((l) => !l)) return setMessage('اكتب المقاسات كده: 40=2 41=3')
    const cost = Math.round(Number(latin(f.cost)) * 100), price = Math.round(Number(latin(f.price)) * 100)
    if (!(cost > 0) || !(price > 0)) return setMessage('اكتب سعر الشراء وسعر البيع')
    setBusy(true)
    const { data, error } = await supabase.rpc('add_stock_with_pin', {
      p_pin: latin(pin), p_supplier: f.supplier, p_category: f.category, p_model: f.model, p_color: f.color,
      p_cost: cost, p_price: price, p_lines: lines.map((l) => ({ size: l![1], qty: Number(l![2]) })),
    })
    setBusy(false)
    if (error) return setMessage('متسجلش، اتأكد من الإنترنت: ' + error.message)
    if (data.error) return setMessage(data.error)
    const labels = lines.map((l) => ({
      name: `${f.model.trim()} - ${f.color.trim()}`, size: l![1], code: data.code, price, count: Number(l![2]) }))
    setLast(labels)
    setMessage(`اتسجلت ✅ كود الصنف ${data.code}`)
    setF(empty)
    onSaved(labels)
  }

  if (!open) return <button onClick={() => setOpen(true)}>إضافة بضاعة (المدير)</button>
  return (
    <form onSubmit={save}>
      <h2>إضافة بضاعة</h2>
      <input type="password" inputMode="numeric" placeholder="كود المدير" value={pin} onChange={(e) => setPin(e.target.value)} />
      {input('supplier', 'المورد')}
      <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
        <option>رجالي</option>
        <option>حريمي</option>
        <option>أطفالي</option>
      </select>
      {input('model', 'الموديل')}
      {input('color', 'اللون')}
      {input('cost', 'سعر شراء القطعة')}
      {input('price', 'سعر بيع القطعة')}
      {input('sizes', 'المقاسات والكميات: 40=2 41=3')}
      <button disabled={busy}>حفظ وطباعة الباركود</button>
      {last.length > 0 && <button type="button" onClick={() => onSaved([...last])}>إعادة طباعة آخر باركود</button>}
      <button type="button" onClick={() => { setOpen(false); setPin(''); setMessage('') }}>قفل</button>
      <p>{message}</p>
    </form>
  )
}
