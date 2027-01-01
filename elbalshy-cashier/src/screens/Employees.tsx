import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import { latin, money } from '../lib'

type Deduction = { id: string; amount: number; reason: string; created_at: string }
type Employee = { id: string; code: number; name: string; job: string; salary: number; deductions: Deduction[] }

export default function Employees({ client }: { client: SupabaseClient }) {
  const [list, setList] = useState<Employee[]>([])
  const [f, setF] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await client.from('employees')
      .select('id, code, name, job, salary, deductions(id, amount, reason, created_at)').order('created_at')
    if (error) return setMessage(error.message)
    setList(data)
  }, [client])
  useEffect(() => { load() }, [load])

  const input = (key: string, label: string) => (
    <input placeholder={label} value={f[key] ?? ''} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
  )
  const cents = (key: string) => Math.round(Number(latin(f[key] ?? '')) * 100)

  async function save(table: string, row: object, clear: string[]) {
    const me = await client.from('members').select('tenant_id').single()
    const { error } = me.error ? me : await client.from(table).insert({ tenant_id: me.data.tenant_id, ...row })
    if (error) return setMessage(error.message)
    setF((old) => ({ ...old, ...Object.fromEntries(clear.map((k) => [k, ''])) }))
    setMessage('اتسجلت ✅')
    load()
  }

  function addEmployee() {
    if (!f.name?.trim() || !(cents('salary') > 0)) return setMessage('اكتب الاسم والراتب')
    save('employees', { name: f.name.trim(), job: f.job?.trim() ?? '', salary: cents('salary') }, ['name', 'job', 'salary'])
  }

  function deduct(e: Employee) {
    const amount = cents('a' + e.id), reason = f['r' + e.id]?.trim()
    if (!(amount > 0) || !reason) return setMessage('اكتب مبلغ الخصم وسببه')
    save('deductions', { employee_id: e.id, amount, reason }, ['a' + e.id, 'r' + e.id])
  }

  const month = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime()

  return (
    <div className="page">
      <h1>الموظفين</h1>
      <div>{input('name', 'اسم الموظف')}{input('job', 'دوره')}{input('salary', 'الراتب الشهري')}
        <button onClick={addEmployee}>إضافة موظف</button></div>
      <p>{message}</p>
      {list.map((e) => {
        const current = e.deductions.filter((d) => Date.parse(d.created_at) >= month)
        const off = current.reduce((n, d) => n + d.amount, 0)
        return (
          <div key={e.id} className="card">
            <h3>{e.name}{e.job && ` - ${e.job}`}</h3>
            <p>كود الموظف: <b>{e.code}</b></p>
            <p>الراتب {money(e.salary)}، خصومات الشهر {money(off)}، الصافي {money(e.salary - off)} جنيه</p>
            {current.map((d) => (
              <p key={d.id} className="muted">{new Date(d.created_at).toLocaleDateString('en-GB')}: {money(d.amount)} جنيه، {d.reason}</p>
            ))}
            {input('a' + e.id, 'مبلغ الخصم')}{input('r' + e.id, 'سبب الخصم')}
            <button onClick={() => deduct(e)}>تسجيل خصم</button>
          </div>
        )
      })}
    </div>
  )
}
