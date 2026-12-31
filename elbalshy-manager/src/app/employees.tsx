import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { isOwner } from '../core/role';
import { useSession } from '../core/session';
import { supabase } from '../core/supabase';
import { brand } from '../theme/brand';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

type Deduction = { id: string; amount: number; reason: string; created_at: string };
type Employee = { id: string; name: string; job: string; salary: number; deductions: Deduction[] };

const num = (v: string) =>
  Number(v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').trim());

function Employees() {
  const { unlocked } = useSession();
  const [list, setList] = useState<Employee[]>([]);
  const [status, setStatus] = useState('');
  const [f, setF] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('employees')
      .select('id, name, job, salary, deductions(id, amount, reason, created_at)').order('created_at');
    if (error) return setStatus('محتاج إنترنت وربط الموبايل بالمحل');
    setStatus('');
    setList(data);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!unlocked || !isOwner()) return <Redirect href="/" />;

  const input = (key: string, label: string, numeric = false) => (
    <TextInput style={s.input} value={f[key] ?? ''} placeholder={label} placeholderTextColor={brand.colors.muted}
      keyboardType={numeric ? 'numeric' : 'default'} onChangeText={(v) => setF((old) => ({ ...old, [key]: v }))} />
  );

  async function save(table: 'employees' | 'deductions', row: object, clear: string[]) {
    const me = await supabase.from('members').select('tenant_id').single();
    const { error } = me.error ? me : await supabase.from(table).insert({ tenant_id: me.data.tenant_id, ...row });
    if (error) return Alert.alert('متسجلش', error.message);
    setF((old) => ({ ...old, ...Object.fromEntries(clear.map((k) => [k, ''])) }));
    load();
  }

  function addEmployee() {
    const salary = Math.round(num(f.salary ?? '') * 100);
    if (!f.name?.trim() || !(salary > 0)) return Alert.alert('اكتب الاسم والراتب');
    save('employees', { name: f.name.trim(), job: f.job?.trim() ?? '', salary }, ['name', 'job', 'salary']);
  }

  function deduct(e: Employee) {
    const amount = Math.round(num(f['a' + e.id] ?? '') * 100), reason = f['r' + e.id]?.trim();
    if (!(amount > 0) || !reason) return Alert.alert('اكتب مبلغ الخصم وسببه');
    save('deductions', { employee_id: e.id, amount, reason }, ['a' + e.id, 'r' + e.id]);
  }

  const month = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>الموظفين</Text>
      {input('name', 'اسم الموظف')}
      {input('job', 'دوره')}
      {input('salary', 'الراتب الشهري', true)}
      <Pressable style={s.button} onPress={addEmployee}><Text style={s.buttonText}>إضافة موظف</Text></Pressable>
      {!!status && <Text style={s.muted}>{status}</Text>}
      {list.map((e) => {
        const current = e.deductions.filter((d) => Date.parse(d.created_at) >= month);
        const off = current.reduce((n, d) => n + d.amount, 0);
        return (
          <View key={e.id} style={s.card}>
            <Text style={s.big}>{e.name}{!!e.job && ` - ${e.job}`}</Text>
            <Text style={s.muted}>الراتب {e.salary / 100}، خصومات الشهر {off / 100}، الصافي {(e.salary - off) / 100} جنيه</Text>
            {current.map((d) => (
              <Text key={d.id} style={s.muted}>
                {new Date(d.created_at).toLocaleDateString('en-GB')}: {d.amount / 100} جنيه، {d.reason}
              </Text>
            ))}
            <View style={{ alignSelf: 'stretch' }}>
              {input('a' + e.id, 'مبلغ الخصم', true)}
              {input('r' + e.id, 'سبب الخصم')}
            </View>
            <Pressable style={s.button} onPress={() => deduct(e)}><Text style={s.buttonText}>تسجيل خصم</Text></Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

export default withShell(Employees);
