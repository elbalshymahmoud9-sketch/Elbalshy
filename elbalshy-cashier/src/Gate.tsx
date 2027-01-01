import type { SupabaseClient } from '@supabase/supabase-js'
import { useState, type FormEvent } from 'react'
import { latin } from './lib'
import { forget, hasCode, setup, unlock } from './manager'

export default function Gate({ onOpen }: { onOpen: (client: SupabaseClient) => void }) {
  const [exists, setExists] = useState(hasCode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [again, setAgain] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!exists && !/^\d{5,12}$/.test(latin(code))) return setMessage('الكود ٥ أرقام أو أكتر')
    if (!exists && latin(code) !== latin(again)) return setMessage('الكودين مش زي بعض')
    setBusy(true)
    setMessage('')
    try {
      onOpen(exists ? await unlock(latin(code)) : await setup(email, password, latin(code)))
    } catch (error) {
      setMessage((error as Error).message)
      setExists(hasCode())
      setBusy(false)
    }
  }

  return (
    <form className="gate" onSubmit={submit}>
      <h2>🔒 قسم المدير</h2>
      {!exists && (
        <>
          <p>أول مرة بس: ادخل بحساب المدير، واعمل كود للكمبيوتر ده</p>
          <input type="email" placeholder="إيميل المدير" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="password" placeholder="باسورد المدير" value={password} onChange={(e) => setPassword(e.target.value)} />
        </>
      )}
      <input autoFocus type="password" inputMode="numeric" placeholder={exists ? 'كود المدير' : 'كود جديد'}
        value={code} onChange={(e) => setCode(e.target.value)} />
      {!exists && <input type="password" inputMode="numeric" placeholder="الكود تاني" value={again} onChange={(e) => setAgain(e.target.value)} />}
      <button disabled={busy}>{exists ? 'فتح' : 'حفظ الكود'}</button>
      {exists && <button type="button" className="ghost" onClick={() => { forget(); setExists(false); setMessage('') }}>نسيت الكود</button>}
      <p>{message}</p>
    </form>
  )
}
