import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import { money } from '../lib'

const states = { pending: 'مستني قرارك', executed: 'اتنفذ ✅', approved: 'وافقت، نفذ الخطوات', rejected: 'مرفوض' }
const kinds = { discount: 'الخصومات', restock: 'طلب البضاعة' }

type Decision = { id: string; title: string; reason: string; success_percent: number; consequences: string
  plan: string; old_price: number | null; new_price: number | null; status: keyof typeof states
  kind: keyof typeof kinds | null; success: boolean | null; sold_after: number | null; profit_before: number | null; profit_after: number | null }

function level(tested: number, wins: number) {
  if (tested < 5) return 'بيتعلم'
  if (tested < 20 || wins / tested < 0.75) return 'بيقترح'
  return 'موثوق'
}

export default function Decisions({ client, onChange }: { client: SupabaseClient; onChange: () => void }) {
  const [list, setList] = useState<Decision[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [rejecting, setRejecting] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await client.from('decisions').select('*').order('created_at', { ascending: false }).limit(1000)
    if (error) return setMessage(error.message)
    setList(data)
  }, [client])
  useEffect(() => { load() }, [load])

  async function analyze() {
    setBusy(true)
    setMessage('بحلل أرقام المحل...')
    const { data, error } = await client.functions.invoke('analyze')
    if (error) {
      const body = await (error as any).context?.json?.().catch(() => null)
      setMessage(body?.error ?? 'التحليل فشل، اتأكد من الإنترنت')
    } else setMessage(data.count ? '' : 'مفيش قرار له أساس كفاية دلوقتي')
    setBusy(false)
    load()
  }

  async function decide(d: Decision, approve: boolean, reason?: string) {
    if (approve && !confirm(d.new_price
      ? `السعر هيتغير من ${money(d.old_price!)} لـ ${money(d.new_price)} جنيه، موافق؟` : `${d.title}، موافق؟`)) return
    const { error } = await client.rpc('decide', { p_id: d.id, p_approve: approve, p_reason: reason ?? null })
    setMessage(error ? error.message : '')
    setRejecting('')
    load()
    onChange()
  }

  return (
    <div className="page">
      <h1>اتخاذ القرارات</h1>
      <button onClick={analyze} disabled={busy}>حلل المحل</button>
      <p>{message}</p>
      <div className="card">
        <h3>خبرة النظام</h3>
        {(Object.keys(kinds) as (keyof typeof kinds)[]).map((kind) => {
          const done = list.filter((d) => d.kind === kind && d.success !== null)
          const wins = done.filter((d) => d.success).length
          return <p key={kind}>{kinds[kind]}: {level(done.length, wins)}، نجح {wins} من {done.length}</p>
        })}
        <p className="muted">التنفيذ دايمًا بموافقتك. النتيجة بتتقاس بعد ١٤ يوم.</p>
      </div>
      {list.slice(0, 30).map((d) => (
        <div key={d.id} className="card">
          <h3>{d.title}</h3>
          <p className="muted">{states[d.status]}، نسبة نجاح تقديرية {d.success_percent}%</p>
          {!!d.new_price && <h3>السعر: {money(d.old_price!)} ← {money(d.new_price)} جنيه</h3>}
          <p>ليه: {d.reason}</p>
          <p>العواقب: {d.consequences}</p>
          <p>التنفيذ: {d.plan}</p>
          {d.success !== null && <h3>{d.success ? 'النتيجة: نجح' : 'النتيجة: ما نجحش'}، اتباع {d.sold_after} قطعة</h3>}
          {d.profit_after !== null && <p>الربح: {money(d.profit_before!)} قبلها ← {money(d.profit_after)} جنيه بعدها</p>}
          {d.status === 'pending' && rejecting !== d.id && (
            <>
              <button onClick={() => decide(d, true)}>Approve</button>
              <button className="ghost" onClick={() => setRejecting(d.id)}>رفض</button>
            </>
          )}
          {d.status === 'pending' && rejecting === d.id && (
            <>
              <p>رافض ليه؟</p>
              <button onClick={() => decide(d, false, 'later')}>مش وقته</button>
              <button onClick={() => decide(d, false, 'unconvinced')}>مش مقتنع</button>
              {!!d.new_price && <button onClick={() => decide(d, false, 'too_big')}>الخصم كبير</button>}
              <button className="ghost" onClick={() => setRejecting('')}>رجوع</button>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
