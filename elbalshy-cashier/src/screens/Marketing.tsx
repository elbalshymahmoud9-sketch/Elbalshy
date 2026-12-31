import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { advice, type Campaign } from '../campaigns'
import { latin } from '../lib'

const empty = { name: '', category: '', percent: '', spend: '', days: '7' }

export default function Marketing({ client, onChange }: { client: SupabaseClient; onChange: () => void }) {
  const [kind, setKind] = useState<'offer' | 'online'>('offer')
  const [list, setList] = useState<Campaign[]>([])
  const [f, setF] = useState(empty)
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await client.rpc('campaign_report')
    if (error) return setMessage('محتاج إنترنت: ' + error.message)
    setList(data)
  }, [client])
  useEffect(() => { load() }, [load])

  const input = (key: keyof typeof empty, label: string) => (
    <input placeholder={label} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
  )

  async function add(e: FormEvent) {
    e.preventDefault()
    const percent = Number(latin(f.percent)), days = Number(latin(f.days)), spend = Math.round(Number(latin(f.spend) || 0) * 100)
    if (!f.name.trim()) return setMessage('اكتب اسم الحملة')
    if (!(days >= 1 && days <= 365)) return setMessage('المدة من يوم لـ ٣٦٥ يوم')
    if (kind === 'offer' && !(Number.isInteger(percent) && percent >= 1 && percent <= 90)) return setMessage('نسبة الخصم من ١ لـ ٩٠')
    if (!(spend >= 0)) return setMessage('راجع تكلفة الإعلان')
    const me = await client.from('members').select('tenant_id').single()
    const { error } = me.error ? me : await client.from('campaigns').insert({
      tenant_id: me.data.tenant_id, name: f.name.trim(), kind, category: f.category || null,
      percent: kind === 'offer' ? percent : null, spend,
      ends_at: new Date(Date.now() + days * 86400000).toISOString() })
    if (error) return setMessage(error.message)
    setF(empty)
    setMessage('اتسجلت ✅')
    load()
    onChange()
  }

  async function stop(c: Campaign) {
    if (!confirm(`توقف "${c.name}"؟`)) return
    const { error } = await client.from('campaigns').update({ ends_at: new Date().toISOString() }).eq('id', c.id)
    if (error) return setMessage(error.message)
    load()
    onChange()
  }

  return (
    <div className="page">
      <h1>التسويق</h1>
      <div className="chips">
        <button className={kind === 'offer' ? '' : 'ghost'} onClick={() => setKind('offer')}>عروض وخصومات</button>
        <button className={kind === 'online' ? '' : 'ghost'} onClick={() => setKind('online')}>تسويق إلكتروني</button>
      </div>
      <form className="card" onSubmit={add}>
        {input('name', kind === 'offer' ? 'اسم العرض' : 'اسم الإعلان (مثلًا فيسبوك)')}
        <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
          <option value="">كل الأقسام</option>
          <option>رجالي</option>
          <option>حريمي</option>
          <option>أطفالي</option>
        </select>
        {kind === 'offer' && input('percent', 'نسبة الخصم ٪')}
        {input('spend', 'تكلفة الإعلان بالجنيه')}
        {input('days', 'المدة بالأيام')}
        <button>ابدأ</button>
        {kind === 'offer' && <p className="muted">الخصم بيتطبق تلقائي في الكاشير. راجع إنه مش أقل من سعر الشراء.</p>}
      </form>
      <p>{message}</p>
      {list.filter((c) => c.kind === kind).map((c) => {
        const running = Date.parse(c.ends_at) > Date.now()
        return (
          <div key={c.id} className="card">
            <h3>{c.name} {running ? '(شغالة)' : '(خلصت)'}</h3>
            <p className="muted">{c.category ?? 'كل الأقسام'}{c.percent && `، خصم ${c.percent}%`}، لحد {new Date(c.ends_at).toLocaleDateString('en-GB')}</p>
            <p>المبيعات: {c.sales_egp} جنيه، {c.pieces} قطعة</p>
            <h3 className={c.net_egp < 0 ? 'bad' : ''}>صافي الربح: {c.net_egp} جنيه</h3>
            <p className="muted">نفس المدة قبلها: مبيعات {c.before_sales_egp}، ربح {c.before_net_egp} جنيه</p>
            {c.no_cost > 0 && <p className="bad">{c.no_cost} قطعة من غير سعر شراء، فالربح أعلى من الحقيقي</p>}
            <p>{advice(c)}</p>
            {running && <button className="ghost" onClick={() => stop(c)}>إيقاف</button>}
          </div>
        )
      })}
    </div>
  )
}
