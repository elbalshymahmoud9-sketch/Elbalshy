import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Text, TextInput } from 'react-native';
import { getRole } from '../core/role';
import { useSession } from '../core/session';
import { messages, whatsappUrl } from '../core/whatsapp';
import { supabase } from '../core/supabase';
import { brand } from '../theme/brand';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

type Customer = { id: string; code: number; name: string; phone: string; visits: number; last_visit: string };

// عميل بقاله أكتر من كده ما زارش المحل
const AWAY_DAYS = 60;

function Customers() {
  const { unlocked } = useSession();
  const [list, setList] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [reasons, setReasons] = useState<{ customer_id: string; reason: string }[]>([]);
  const [status, setStatus] = useState('جاري التحميل...');

  useFocusEffect(useCallback(() => {
    supabase.from('returns').select('customer_id, reason').not('customer_id', 'is', null)
      .order('created_at', { ascending: false }).limit(1000).then(({ data }) => setReasons(data ?? []));
    supabase.from('customers').select('*').order('last_visit', { ascending: false }).limit(1000)
      .then(({ data, error }) => {
        if (error || !data) return setStatus('محتاج إنترنت وربط الموبايل بالمحل');
        setList(data);
        setStatus(data.length ? '' : 'لسه مفيش عملاء');
      });
  }, []));
  if (!unlocked || !['owner', 'support'].includes(getRole())) return <Redirect href="/" />;

  const shown = list.filter((x) => `${x.code} ${x.name} ${x.phone}`.includes(search.trim()));

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>العملاء</Text>
      <TextInput style={s.input} value={search} onChangeText={setSearch}
        placeholder="ابحث بالكود أو الاسم أو التليفون" placeholderTextColor={brand.colors.muted} />
      {!!status && <Text style={s.muted}>{status}</Text>}
      {shown.map((x) => {
        const days = Math.floor((Date.now() - Date.parse(x.last_visit)) / 86400000);
        return (
          <Pressable key={x.id} style={s.card} onPress={() => Linking.openURL(`tel:${x.phone}`)}>
            <Text style={s.big}>{x.name || 'بدون اسم'} - {x.code}</Text>
            <Text style={s.muted}>{x.phone} (اضغط للاتصال)</Text>
            <Text style={s.muted}>{x.visits >= 3 ? '⭐ عميل مميز، ' : ''}{x.visits} زيارة</Text>
            {days > AWAY_DAYS && <Text style={[s.muted, { color: brand.colors.error }]}>بقاله {days} يوم ما زارش المحل</Text>}
            {reasons.filter((r) => r.customer_id === x.id).map((r, i) => (
              <Text key={i} style={s.muted}>رجّع: {r.reason}</Text>
            ))}
            {messages(x.name, reasons.some((r) => r.customer_id === x.id), days > AWAY_DAYS).map((m) => (
              <Pressable key={m.label} style={s.button}
                onPress={() => Linking.openURL(whatsappUrl(x.phone, m.text)).catch(() => Alert.alert('واتساب مفتحش'))}>
                <Text style={s.buttonText}>واتساب: {m.label}</Text>
              </Pressable>
            ))}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export default withShell(Customers);
