// جلسة المدير على الكمبيوتر ده، متشفرة بكود المدير
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { KEY, URL } from './lib'

const STORE = 'manager-vault'
type Vault = { salt: string; iv: string; data: string; tries: number }

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const raw = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
const vault = (): Vault | null => JSON.parse(localStorage.getItem(STORE) ?? 'null')

export const hasCode = () => vault() !== null
export const forget = () => localStorage.removeItem(STORE)

async function derive(code: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

async function store(key: CryptoKey, salt: Uint8Array, token: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token))
  localStorage.setItem(STORE, JSON.stringify({ salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)), tries: 0 }))
}

const client = () => createClient(URL, KEY, { auth: { persistSession: false, storageKey: 'manager' } })

// التوكن بيتغير مع الوقت، فبنشفر الجديد أول ما يوصل
function keep(c: SupabaseClient, key: CryptoKey, salt: Uint8Array) {
  c.auth.onAuthStateChange((_, session) => {
    if (session && hasCode()) store(key, salt, session.refresh_token)
  })
}

export async function setup(email: string, password: string, code: string) {
  const c = client()
  const { data, error } = await c.auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw new Error('الإيميل أو الباسورد غلط، أو مفيش إنترنت')
  const me = await c.from('members').select('role').single()
  if (me.data?.role !== 'owner') throw new Error('الحساب ده مش حساب المدير العام')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await derive(code, salt)
  await store(key, salt, data.session.refresh_token)
  keep(c, key, salt)
  return c
}

export async function unlock(code: string) {
  const v = vault()
  if (!v) throw new Error('لسه مفيش كود')
  const salt = raw(v.salt)
  const key = await derive(code, salt)
  let token: string
  try {
    token = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw(v.iv) }, key, raw(v.data)))
  } catch {
    if (v.tries >= 4) {
      forget()
      throw new Error('٥ محاولات غلط. الكود اتمسح، ادخل بإيميل المدير من جديد')
    }
    localStorage.setItem(STORE, JSON.stringify({ ...v, tries: v.tries + 1 }))
    throw new Error('الكود غلط')
  }
  const c = client()
  const { data, error } = await c.auth.refreshSession({ refresh_token: token })
  if (error || !data.session) throw new Error('محتاج إنترنت. لو النت شغال، دوس "نسيت الكود" وادخل من جديد')
  await store(key, salt, data.session.refresh_token)
  keep(c, key, salt)
  return c
}
