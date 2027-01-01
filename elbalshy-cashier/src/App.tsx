import type { SupabaseClient } from '@supabase/supabase-js'
import JsBarcode from 'jsbarcode'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { available, queue, sync } from './Cashier'
import Gate from './Gate'
import { pieceCode, supabase, type Item, type Label } from './lib'
import Customers from './screens/Customers'
import Decisions from './screens/Decisions'
import Employees from './screens/Employees'
import Inventory from './screens/Inventory'
import Marketing from './screens/Marketing'
import Reports from './screens/Reports'
import Returns from './screens/Returns'
import Sales from './screens/Sales'
import Suppliers from './screens/Suppliers'
import Updates from './Updates'

const pages = [
  { id: 'sales', name: 'المبيعات', icon: '🧾' },
  { id: 'returns', name: 'المرتجعات', icon: '↩️', locked: true },
  { id: 'inventory', name: 'المخزون', icon: '📦' },
  { id: 'suppliers', name: 'الموردين', icon: '🚚' },
  { id: 'reports', name: 'التقارير', icon: '📊', locked: true },
  { id: 'decisions', name: 'القرارات', icon: '💡', locked: true },
  { id: 'employees', name: 'الموظفين', icon: '🪪', locked: true },
  { id: 'customers', name: 'العملاء', icon: '👥', locked: true },
  { id: 'marketing', name: 'التسويق', icon: '📣', locked: true },
] as const

type Page = (typeof pages)[number]['id']

// قفل تلقائي لو الجهاز اتساب
const IDLE = 5 * 60 * 1000

function Barcode({ code }: { code: string }) {
  const ref = useCallback((node: SVGSVGElement | null) => {
    if (node) JsBarcode(node, code, { format: 'CODE128', height: 40, width: 2, fontSize: 14, margin: 4 })
  }, [code])
  return <svg ref={ref} />
}

export default function App() {
  const [signedIn, setSignedIn] = useState(() => !!localStorage.getItem('tenant'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [page, setPage] = useState<Page>('sales')
  const [manager, setManager] = useState<SupabaseClient | null>(null)
  const [asking, setAsking] = useState(false)
  const [items, setItems] = useState<Item[]>(available)
  const [waiting, setWaiting] = useState(() => queue().length)
  const [status, setStatus] = useState('')
  const [printing, setPrinting] = useState<ReactNode>(null)
  const idle = useRef(0)

  const show = () => { setItems(available()); setWaiting(queue().length) }
  const refresh = () => {
    show()
    sync()
      .then(() => setStatus('متصل ✅'))
      .catch((e) => setStatus('مفيش مزامنة: ' + e.message))
      .finally(show)
  }

  const lock = () => {
    manager?.auth.stopAutoRefresh()
    setManager(null)
    setAsking(false)
  }

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) setSignedIn(true)
      else if (event === 'SIGNED_OUT') setSignedIn(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!signedIn) return
    refresh()
    const timer = setInterval(refresh, 30000)
    window.addEventListener('online', refresh)
    return () => { clearInterval(timer); window.removeEventListener('online', refresh) }
  }, [signedIn])
  useEffect(() => {
    if (!manager) return
    const touch = () => {
      clearTimeout(idle.current)
      idle.current = window.setTimeout(lock, IDLE)
    }
    touch()
    window.addEventListener('pointerdown', touch)
    window.addEventListener('keydown', touch)
    return () => {
      clearTimeout(idle.current)
      window.removeEventListener('pointerdown', touch)
      window.removeEventListener('keydown', touch)
    }
  }, [manager])
  useEffect(() => {
    if (!printing) return
    window.print()
    setPrinting(null)
  }, [printing])

  const printLabels = (labels: Label[]) => setPrinting(
    <div className="labels">
      {labels.flatMap((l) => Array.from({ length: l.count }, (_, i) => (
        <div key={`${l.code}-${l.size}-${i}`} className="label">
          <div>{l.name}، مقاس {l.size}</div>
          <Barcode code={pieceCode(l.code, l.size)} />
          <div>{l.price / 100} جنيه</div>
        </div>
      )))}
    </div>,
  )

  async function login(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setMessage(error ? 'الإيميل أو الباسورد غلط، أو مفيش إنترنت' : '')
    // يظهر للمدير في سجل الدخول على الموبايل
    if (!error) await supabase.rpc('record_login', { p_platform: 'windows', p_device: 'جهاز الكاشير' })
  }

  if (!signedIn)
    return (
      <form className="gate login" onSubmit={login}>
        <h1>Elbalshy</h1>
        <p>إدارة المحل - دخول جهاز الكاشير</p>
        <input type="email" placeholder="الإيميل" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input type="password" placeholder="كلمة المرور" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button>دخول</button>
        <p>{message}</p>
      </form>
    )

  function go(id: Page, locked: boolean) {
    // الرجوع للمبيعات بيقفل قسم المدير
    if (id === 'sales') lock()
    else setAsking(locked && !manager)
    setPage(id)
  }

  const locked = !!pages.find((p) => p.id === page && 'locked' in p)

  return (
    <>
      <div className="shell">
        <nav>
          {pages.map((p) => (
            <button key={p.id} className={page === p.id ? 'on' : ''} onClick={() => go(p.id, 'locked' in p)}>
              <span>{p.icon}</span>
              {p.name}{'locked' in p && !manager && ' 🔒'}
            </button>
          ))}
          {manager
            ? <button onClick={lock}><span>🔒</span>قفل المدير</button>
            : <button onClick={() => setAsking(true)}><span>🔑</span>دخول المدير</button>}
          <Updates />
        </nav>
        <div className="panel">
          {(asking || locked) && !manager && <Gate onOpen={(c) => {
            setManager(c)
            setAsking(false)
            c.rpc('record_login', { p_platform: 'windows', p_device: 'دخول بكود المدير' }).then(() => {})
          }} />}
          <div hidden={page !== 'sales' || asking}>
            <Sales items={items} waiting={waiting} status={status} refresh={refresh}
              print={setPrinting} printLabels={printLabels} />
          </div>
          {manager && page === 'returns' && <Returns client={manager} refresh={refresh} />}
          {!asking && page === 'inventory' && <Inventory items={items} manager={manager} refresh={refresh} printLabels={printLabels} />}
          {!asking && page === 'suppliers' && <Suppliers client={manager ?? supabase} />}
          {manager && page === 'reports' && <Reports client={manager} />}
          {manager && page === 'employees' && <Employees client={manager} />}
          {manager && page === 'customers' && <Customers client={manager} />}
          {manager && page === 'marketing' && <Marketing client={manager} onChange={refresh} />}
          {manager && page === 'decisions' && <Decisions client={manager} onChange={refresh} />}
        </div>
      </div>
      {printing && createPortal(<div className="print">{printing}</div>, document.body)}
    </>
  )
}
