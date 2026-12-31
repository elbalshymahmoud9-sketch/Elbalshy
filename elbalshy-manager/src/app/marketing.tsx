import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { advice, Campaign } from '../core/campaigns';
import { isOwner } from '../core/role';
import { useSession } from '../core/session';
import { supabase } from '../core/supabase';
import { sync } from '../core/sync';
import { brand } from '../theme/brand';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

const num = (v: string) =>
  Number(v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').trim());
const empty = { name: '', category: '', percent: '', spend: '', days: '7' };

function Marketing() {
  const { unlocked } = useSession();
  const [kind, setKind] = useState<'offer' | 'online'>('offer');
  const [list, setList] = useState<Campaign[]>([]);
  const [f, setF] = useState(empty);
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    await sync().catch(() => {});
    const { data, error } = await supabase.rpc('campaign_report');
    if (error) return setStatus('محتاج إنترنت وربط الموبايل بالمحل');
    setStatus('');
    setList(data);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!unlocked || !isOwner()) return <Redirect href="/" />;

  const input = (key: keyof typeof empty, label: string, numeric = false) => (
    <TextInput style={s.input} value={f[key]} placeholder={label} placeholderTextColor={brand.colors.muted}
      keyboardType={numeric ? 'numeric' : 'default'} onChangeText={(v) => setF((old) => ({ ...old, [key]: v }))} />
  );
  const chip = (label: string, on: boolean, press: () => void) => (
    <Pressable key={label} onPress={press} style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20,
      backgroundColor: on ? brand.colors.primary : brand.colors.soft }}>
      <Text style={{ color: on ? brand.colors.background : brand.colors.text }}>{label}</Text>
    </Pressable>
  );
  const chips = { flexDirection: 'row-reverse' as const, flexWrap: 'wrap' as const, justifyContent: 'center' as const, gap: 8 };

  async function add() {
    const percent = num(f.percent), days = num(f.days), spend = Math.round(num(f.spend || '0') * 100);
    if (!f.name.trim()) return Alert.alert('اكتب اسم الحملة');
    if (!(days >= 1 && days <= 365)) return Alert.alert('المدة من يوم لـ ٣٦٥ يوم');
    if (kind === 'offer' && !(Number.isInteger(percent) && percent >= 1 && percent <= 90)) return Alert.alert('نسبة الخصم من ١ لـ ٩٠');
    if (!(spend >= 0)) return Alert.alert('راجع تكلفة الإعلان');
    const me = await supabase.from('members').select('tenant_id').single();
    const { error } = me.error ? me : await supabase.from('campaigns').insert({
      tenant_id: me.data.tenant_id, name: f.name.trim(), kind, category: f.category || null,
      percent: kind === 'offer' ? percent : null, spend,
      ends_at: new Date(Date.now() + days * 86400000).toISOString() });
    if (error) return Alert.alert('متسجلش', error.message);
    setF(empty);
    load();
  }

  const stop = (c: Campaign) => Alert.alert('توقف الحملة؟', c.name, [
    { text: 'رجوع' },
    { text: 'إيقاف', onPress: async () => {
      const { error } = await supabase.from('campaigns').update({ ends_at: new Date().toISOString() }).eq('id', c.id);
      if (error) return Alert.alert('متوقفتش', error.message);
      load();
    } },
  ]);

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>التسويق</Text>
      <View style={chips}>
        {chip('عروض وخصومات', kind === 'offer', () => setKind('offer'))}
        {chip('تسويق إلكتروني', kind === 'online', () => setKind('online'))}
      </View>
      {input('name', kind === 'offer' ? 'اسم العرض' : 'اسم الإعلان (مثلًا فيسبوك)')}
      <View style={chips}>
        {['', 'رجالي', 'حريمي', 'أطفالي'].map((x) =>
          chip(x || 'كل الأقسام', f.category === x, () => setF((old) => ({ ...old, category: x }))))}
      </View>
      {kind === 'offer' && input('percent', 'نسبة الخصم ٪', true)}
      {input('spend', 'تكلفة الإعلان بالجنيه', true)}
      {input('days', 'المدة بالأيام', true)}
      <Pressable style={s.button} onPress={add}><Text style={s.buttonText}>ابدأ</Text></Pressable>
      {!!status && <Text style={s.muted}>{status}</Text>}
      {list.filter((c) => c.kind === kind).map((c) => {
        const running = Date.parse(c.ends_at) > Date.now();
        return (
          <View key={c.id} style={s.card}>
            <Text style={s.big}>{c.name} {running ? '(شغالة)' : '(خلصت)'}</Text>
            <Text style={s.muted}>{c.category ?? 'كل الأقسام'}{c.percent ? `، خصم ${c.percent}%` : ''}</Text>
            <Text style={s.muted}>المبيعات: {c.sales_egp} جنيه، {c.pieces} قطعة</Text>
            <Text style={[s.big, c.net_egp < 0 && { color: brand.colors.error }]}>صافي الربح: {c.net_egp} جنيه</Text>
            <Text style={s.muted}>قبلها: مبيعات {c.before_sales_egp}، ربح {c.before_net_egp}</Text>
            {c.no_cost > 0 && <Text style={s.muted}>{c.no_cost} قطعة من غير سعر شراء</Text>}
            <Text style={s.muted}>{advice(c)}</Text>
            {running && <Pressable style={s.button} onPress={() => stop(c)}><Text style={s.buttonText}>إيقاف</Text></Pressable>}
          </View>
        );
      })}
    </ScrollView>
  );
}

export default withShell(Marketing);
