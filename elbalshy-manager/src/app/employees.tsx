import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { isOwner } from '../core/role';
import { useSession } from '../core/session';
import { staffCall } from '../core/staff';
import { supabase } from '../core/supabase';
import { brand } from '../theme/brand';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

type Deduction = { id: string; amount: number; reason: string; created_at: string };
type Employee = {
  id: string; code: number; name: string; job: string; salary: number;
  app_role: string | null; active: boolean; deductions: Deduction[];
};

const appRoles = [
  { key: null, name: 'من غير دخول للموبايل' },
  { key: 'department', name: 'رئيس قسم' },
  { key: 'support', name: 'خدمة عملاء' },
  { key: 'cashier', name: 'كاشير' },
] as const;

const empty = { id: '', name: '', job: '', salary: '', app_role: null as string | null, active: true };

const num = (v: string) =>
  Number(v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').trim());

function Employees() {
  const { unlocked } = useSession();
  const [list, setList] = useState<Employee[]>([]);
  const [status, setStatus] = useState('');
  const [form, setForm] = useState(empty);
  const [f, setF] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('employees')
      .select('id, code, name, job, salary, app_role, active, deductions(id, amount, reason, created_at)').order('created_at');
    if (error) return setStatus('محتاج إنترنت وربط الموبايل بالمحل');
    setStatus('');
    setList(data);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!unlocked || !isOwner()) return <Redirect href="/" />;

  async function call(body: object, done: (code: number) => void) {
    if (busy) return;
    setBusy(true);
    try {
      done((await staffCall(body)).code);
    } catch (e) {
      Alert.alert('متسجلش', (e as Error).message);
    }
    setBusy(false);
    load();
  }

  function save() {
    const salary = Math.round(num(form.salary) * 100);
    if (!form.name.trim() || !(salary > 0)) return Alert.alert('اكتب الاسم والراتب');
    call({ action: 'save', ...form, id: form.id || undefined, salary }, (code) => {
      setForm(empty);
      Alert.alert('اتسجل ✅', `كود ${form.name.trim()}: ${code}`);
    });
  }

  const recode = (e: Employee) => Alert.alert('كود جديد؟', `الكود القديم لـ${e.name} هيبطل`, [
    { text: 'رجوع' },
    { text: 'غيّر الكود', onPress: () => call({ action: 'recode', id: e.id }, (code) => Alert.alert('الكود الجديد', String(code))) },
  ]);

  async function deduct(e: Employee) {
    const amount = Math.round(num(f['a' + e.id] ?? '') * 100), reason = f['r' + e.id]?.trim();
    if (!(amount > 0) || !reason) return Alert.alert('اكتب مبلغ الخصم وسببه');
    const me = await supabase.from('members').select('tenant_id').single();
    const { error } = me.error ? me
      : await supabase.from('deductions').insert({ tenant_id: me.data.tenant_id, employee_id: e.id, amount, reason });
    if (error) return Alert.alert('متسجلش', error.message);
    setF((old) => ({ ...old, ['a' + e.id]: '', ['r' + e.id]: '' }));
    load();
  }

  const field = (value: string, onChange: (v: string) => void, label: string, numeric = false) => (
    <TextInput style={s.input} value={value} placeholder={label} placeholderTextColor={brand.colors.muted}
      keyboardType={numeric ? 'numeric' : 'default'} onChangeText={onChange} />
  );
  const button = (text: string, onPress: () => void) => (
    <Pressable style={s.button} onPress={onPress} disabled={busy}><Text style={s.buttonText}>{text}</Text></Pressable>
  );

  const month = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>الموظفين</Text>
      <View style={[s.card, { alignItems: 'stretch' }]}>
        <Text style={s.big}>{form.id ? 'تعديل موظف' : 'موظف جديد'}</Text>
        {field(form.name, (name) => setForm({ ...form, name }), 'اسم الموظف')}
        {field(form.job, (job) => setForm({ ...form, job }), 'وظيفته')}
        {field(form.salary, (salary) => setForm({ ...form, salary }), 'الراتب الشهري', true)}
        <Text style={s.muted}>دخوله على التطبيق</Text>
        {appRoles.map((r) => (
          <Pressable key={r.name} onPress={() => setForm({ ...form, app_role: r.key })}>
            <Text style={s.big}>{form.app_role === r.key ? '◉' : '○'} {r.name}</Text>
          </Pressable>
        ))}
        {!!form.id && (
          <Pressable onPress={() => setForm({ ...form, active: !form.active })}>
            <Text style={s.big}>{form.active ? '☑' : '☐'} شغال (شيل العلامة لو ساب الشغل)</Text>
          </Pressable>
        )}
        {button(form.id ? 'حفظ التعديل' : 'إضافة موظف', save)}
        {!!form.id && button('إلغاء', () => setForm(empty))}
      </View>
      {!!status && <Text style={s.muted}>{status}</Text>}
      {list.map((e) => {
        const current = e.deductions.filter((d) => Date.parse(d.created_at) >= month);
        const off = current.reduce((n, d) => n + d.amount, 0);
        return (
          <View key={e.id} style={s.card}>
            <Text style={s.big}>{e.name}{!!e.job && ` - ${e.job}`}{!e.active && ' (ساب الشغل)'}</Text>
            <Text style={s.big}>الكود: {e.code}</Text>
            <Text style={s.muted}>{appRoles.find((r) => r.key === e.app_role)?.name}</Text>
            <Text style={s.muted}>الراتب {e.salary / 100}، خصومات الشهر {off / 100}، الصافي {(e.salary - off) / 100} جنيه</Text>
            {current.map((d) => (
              <Text key={d.id} style={s.muted}>
                {new Date(d.created_at).toLocaleDateString('en-GB')}: {d.amount / 100} جنيه، {d.reason}
              </Text>
            ))}
            {button('تعديل', () => setForm({ id: e.id, name: e.name, job: e.job, salary: String(e.salary / 100),
              app_role: e.app_role, active: e.active }))}
            {button('كود جديد', () => recode(e))}
            <View style={{ alignSelf: 'stretch' }}>
              {field(f['a' + e.id] ?? '', (v) => setF((old) => ({ ...old, ['a' + e.id]: v })), 'مبلغ الخصم', true)}
              {field(f['r' + e.id] ?? '', (v) => setF((old) => ({ ...old, ['r' + e.id]: v })), 'سبب الخصم')}
            </View>
            {button('تسجيل خصم', () => deduct(e))}
          </View>
        );
      })}
    </ScrollView>
  );
}

export default withShell(Employees);
