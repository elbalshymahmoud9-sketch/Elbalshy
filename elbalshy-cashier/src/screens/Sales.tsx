import { useState, type FormEvent, type ReactNode } from 'react'
import Cashier from '../Cashier'
import { money, type Item, type Label } from '../lib'
import { activeShift, closeShift, openShifts, selectShift, startShift, type Shift } from '../shifts'

type Props = {
  items: Item[]; waiting: number; status: string; refresh: () => void
  print: (node: ReactNode) => void; printLabels: (labels: Label[]) => void
}
type View = 'menu' | 'pick' | 'close' | 'start' | 'sell'

const time = (iso: string) => new Date(iso).toLocaleString('en-GB')

function Report({ shift }: { shift: Shift }) {
  return (
    <div className="invoice">
      <h2>Elbalshy</h2>
      <h3>إقفال وردية</h3>
      <p>{shift.employee_name} - كود <bdi dir="ltr">{shift.employee_code}</bdi></p>
      <p>من: {time(shift.started_at)}</p>
      <p>إلى: {time(new Date().toISOString())}</p>
      <hr />
      <p>عدد الفواتير: {shift.invoices}</p>
      <h3>مبيعات الوردية: {money(shift.total)} جنيه</h3>
    </div>
  )
}

export default function Sales(props: Props) {
  const [view, setView] = useState<View>(() => (activeShift() ? 'sell' : 'menu'))
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const shift = activeShift()
  const open = openShifts()

  const go = (next: View) => { setMessage(''); setCode(''); setView(next) }

  async function start(e: FormEvent) {
    e.preventDefault()
    try {
      await startShift(code)
      go('sell')
      props.refresh()
    } catch (error) {
      setMessage((error as Error).message)
    }
  }

  function close(s: Shift) {
    if (!confirm(`إقفال وردية ${s.employee_name}؟ الفواتير: ${s.invoices}، الإجمالي: ${money(s.total)} جنيه`)) return
    props.print(<Report shift={s} />)
    closeShift(s.id)
    go('menu')
    props.refresh()
  }

  if (view === 'sell' && shift)
    return (
      <>
        <div className="row">
          <b>وردية {shift.employee_name} (كود {shift.employee_code})</b>
          <span className="muted">{shift.invoices} فاتورة، {money(shift.total)} جنيه</span>
          <button className="ghost" onClick={() => go('menu')}>الورديات</button>
        </div>
        <Cashier {...props} shift={shift} />
      </>
    )

  return (
    <div className="page">
      <h1>المبيعات</h1>
      <div className="tiles">
        <button onClick={() => go('pick')}><span>👤</span>اختيار الوردية</button>
        <button onClick={() => go('close')}><span>🔚</span>إقفال وردية</button>
        <button onClick={() => go('start')}><span>▶️</span>بدء وردية جديدة</button>
      </div>
      {view === 'start' && (
        <form className="gate" onSubmit={start}>
          <p>اكتب كود الموظف</p>
          <input autoFocus type="password" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
          <button>ابدأ الوردية</button>
        </form>
      )}
      {(view === 'pick' || view === 'close') && (
        <>
          {!open.length && <p className="muted">مفيش ورديات مفتوحة</p>}
          {open.map((s) => (
            <div key={s.id} className="card row">
              <span><b>{s.employee_name}</b> - من {time(s.started_at)}</span>
              {view === 'pick'
                ? <button onClick={() => { selectShift(s.id); go('sell') }}>اختيار</button>
                : <button onClick={() => close(s)}>إقفال</button>}
            </div>
          ))}
        </>
      )}
      <p className="bad">{message}</p>
    </div>
  )
}
