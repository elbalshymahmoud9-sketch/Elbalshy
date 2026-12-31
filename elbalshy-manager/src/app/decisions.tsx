import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { isOwner } from '../core/role';
import { useSession } from '../core/session';
import { supabase } from '../core/supabase';
import { sync } from '../core/sync';
import { brand } from '../theme/brand';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

type Decision = { id: string; title: string; reason: string; success_percent: number; consequences: string;
  plan: string; old_price: number | null; new_price: number | null; status: keyof typeof states; kind: keyof typeof kinds | null; success: boolean | null; sold_after: number | null; profit_before: number | null; profit_after: number | null };

const kinds = { discount: 'الخصومات', restock: 'طلب البضاعة' };

// مستوى الثقة في كل نوع قرار، مبني على النتايج الحقيقية بس
function level(tested: number, wins: number) {
  if (tested < 5) return 'بيتعلم';
  if (tested < 20 || wins / tested < 0.75) return 'بيقترح';
  return 'موثوق';
}

const states = { pending: 'مستني قرارك', executed: 'اتنفذ ✅', approved: 'وافقت، نفذ الخطوات', rejected: 'مرفوض' };

function Decisions() {
  const { unlocked } = useSession();
  const [list, setList] = useState<Decision[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('decisions').select('*')
      .order('created_at', { ascending: false }).limit(1000);
    if (error) return setStatus('محتاج إنترنت وربط الموبايل بالمحل');
    setList(data);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!unlocked || !isOwner()) return <Redirect href="/" />;

  async function analyze() {
    setBusy(true);
    setStatus('بحلل أرقام المحل...');
    try {
      await sync();
      const { data, error } = await supabase.functions.invoke('analyze');
      if (error) {
        const body = await (error as any).context?.json?.().catch(() => null);
        throw new Error(body?.error ?? 'التحليل فشل، اتأكد من الإنترنت');
      }
      setStatus(data.count ? '' : 'مفيش قرار له أساس كفاية دلوقتي');
      await load();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'التحليل فشل');
    } finally {
      setBusy(false);
    }
  }

  async function decide(d: Decision, approve: boolean, reason?: 'later' | 'unconvinced' | 'too_big') {
    const { error } = await supabase.rpc('decide', { p_id: d.id, p_approve: approve, p_reason: reason ?? null });
    if (error) Alert.alert('متنفذش', error.message);
    await load();
    sync().catch(() => {});
  }

  // أندرويد بيعرض ٣ زراير بس، والرجوع بيقفل من غير رفض
  const reject = (d: Decision) =>
    Alert.alert('رافض ليه؟', 'النظام بيتعلم من السبب', [
      { text: 'مش وقته', onPress: () => decide(d, false, 'later') },
      { text: 'مش مقتنع', onPress: () => decide(d, false, 'unconvinced') },
      ...(d.new_price ? [{ text: 'الخصم كبير', onPress: () => decide(d, false, 'too_big' as const) }] : []),
    ], { cancelable: true });

  const confirm = (d: Decision) =>
    Alert.alert('توافق على القرار؟', d.new_price
      ? `السعر هيتغير من ${d.old_price! / 100} لـ ${d.new_price / 100} جنيه`
      : d.title, [{ text: 'رجوع' }, { text: 'موافق', onPress: () => decide(d, true) }]);

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.title}>اتخاذ القرارات</Text>
      <Pressable style={s.button} onPress={analyze} disabled={busy}>
        <Text style={s.buttonText}>حلل المحل</Text>
      </Pressable>
      {!!status && <Text style={s.muted}>{status}</Text>}
      <View style={s.card}>
        <Text style={s.big}>خبرة النظام</Text>
        {(Object.keys(kinds) as (keyof typeof kinds)[]).map((kind) => {
          const done = list.filter((d) => d.kind === kind && d.success !== null);
          const wins = done.filter((d) => d.success).length;
          return (
            <Text key={kind} style={s.muted}>
              {kinds[kind]}: {level(done.length, wins)}، نجح {wins} من {done.length}
            </Text>
          );
        })}
        <Text style={s.muted}>
          وافقت على {list.filter((d) => d.status === 'executed' || d.status === 'approved').length} ورفضت {list.filter((d) => d.status === 'rejected').length}
        </Text>
        <Text style={s.muted}>التنفيذ دايمًا بموافقتك. النتيجة بتتقاس بعد ١٤ يوم.</Text>
      </View>
      {list.slice(0, 30).map((d) => (
        <View key={d.id} style={s.card}>
          <Text style={s.big}>{d.title}</Text>
          <Text style={s.muted}>{states[d.status]}، نسبة نجاح تقديرية {d.success_percent}%</Text>
          {!!d.new_price && <Text style={s.big}>السعر: {d.old_price! / 100} ← {d.new_price / 100} جنيه</Text>}
          <Text style={s.muted}>ليه: {d.reason}</Text>
          <Text style={s.muted}>العواقب: {d.consequences}</Text>
          <Text style={s.muted}>التنفيذ: {d.plan}</Text>
          {d.success !== null && (
            <Text style={s.big}>{d.success ? 'النتيجة: نجح' : 'النتيجة: ما نجحش'}، اتباع {d.sold_after} قطعة</Text>
          )}
          {d.profit_after !== null && (
            <Text style={s.muted}>الربح: {d.profit_before! / 100} قبلها ← {d.profit_after / 100} جنيه بعدها</Text>
          )}
          {d.status === 'pending' && (
            <View style={{ flexDirection: 'row-reverse', gap: 10, marginTop: 8 }}>
              <Pressable style={s.button} onPress={() => confirm(d)}>
                <Text style={s.buttonText}>Approve</Text>
              </Pressable>
              <Pressable style={[s.button, { backgroundColor: brand.colors.muted }]} onPress={() => reject(d)}>
                <Text style={s.buttonText}>رفض</Text>
              </Pressable>
            </View>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

export default withShell(Decisions);
