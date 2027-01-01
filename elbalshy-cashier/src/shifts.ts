// الورديات محفوظة على الجهاز عشان تشتغل من غير إنترنت، وبتترفع مع المزامنة
import { latin, supabase } from './lib'

export type Shift = {
  id: string; tenant_id: string; employee_code: number; employee_name: string; started_at: string
  closed_at?: string; total: number; invoices: number
}
type Staff = { name: string; code_hash: string }

const read = <T,>(key: string, empty: T): T => JSON.parse(localStorage.getItem(key) ?? 'null') ?? empty
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value))

export const shifts = () => read<Shift[]>('shifts', [])
export const openShifts = () => shifts().filter((s) => !s.closed_at)
export const activeShift = () => openShifts().find((s) => s.id === localStorage.getItem('shift')) ?? null
export const selectShift = (id: string) => localStorage.setItem('shift', id)

const hash = async (text: string) => Array.from(
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
  (b) => b.toString(16).padStart(2, '0')).join('')

export async function loadStaff() {
  const { data, error } = await supabase.rpc('staff_list')
  if (error) throw new Error(error.message)
  write('staff', data)
}

export async function startShift(input: string) {
  const code = latin(input)
  if (!/^\d{6}$/.test(code)) throw new Error('كود الموظف ٦ أرقام')
  const tenant_id = read('tenant', '')
  if (!tenant_id) throw new Error('لازم تتصل بالنت مرة واحدة الأول')
  await loadStaff().catch(() => {})
  const wanted = await hash(code)
  const staff = read<Staff[]>('staff', []).find((s) => s.code_hash === wanted)
  if (!staff) throw new Error('الكود غلط، أو الموظف لسه ما اتضافش')
  const open = openShifts().find((s) => s.employee_code === Number(code))
  if (open) return selectShift(open.id)
  const shift: Shift = { id: crypto.randomUUID(), tenant_id, employee_code: Number(code), employee_name: staff.name,
    started_at: new Date().toISOString(), total: 0, invoices: 0 }
  write('shifts', [...shifts(), shift])
  selectShift(shift.id)
}

export function countSale(id: string, total: number) {
  write('shifts', shifts().map((s) => (s.id === id ? { ...s, total: s.total + total, invoices: s.invoices + 1 } : s)))
}

export function closeShift(id: string) {
  write('shifts', shifts().map((s) => (s.id === id ? { ...s, closed_at: new Date().toISOString() } : s)))
  localStorage.removeItem('shift')
}

export async function uploadShifts() {
  for (const shift of shifts()) {
    const { closed_at, total, invoices, ...head } = shift
    const added = await supabase.from('shifts').upsert(head, { onConflict: 'id', ignoreDuplicates: true })
    if (added.error) throw new Error(added.error.message)
    if (!closed_at) continue
    const done = await supabase.from('shifts').update({ closed_at, total, invoices }).eq('id', shift.id)
    if (done.error) throw new Error(done.error.message)
    // اتقفلت واترفعت، مش محتاجينها على الجهاز
    write('shifts', shifts().filter((s) => s.id !== shift.id))
  }
}
