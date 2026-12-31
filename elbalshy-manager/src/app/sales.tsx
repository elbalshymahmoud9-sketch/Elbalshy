import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { buckets, Period, periods, previousCutoff, totals } from '../core/periods';
import { Sale, salesSince, voidSale } from '../core/sales';
import { isOwner } from '../core/role';
import { useSession } from '../core/session';
import { sync } from '../core/sync';
import { brand } from '../theme/brand';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

function Sales() {
  const { unlocked } = useSession();
  const [sales, setSales] = useState<Sale[]>([]);
  const [status, setStatus] = useState('');
  const [period, setPeriod] = useState<Period>('day');

  const load = useCallback(async () => {
    try {
      // أقدم تاريخ ممكن نحتاجه: السنة اللي قبل السنة الحالية
      const since = buckets('year', 1)[0].from;
      setSales(await salesSince(since));
      setStatus('جاري المزامنة...');
      const linked = await sync();
      setSales(await salesSince(since));
      setStatus(linked ? 'آخر تحديث ' + new Date().toLocaleTimeString('en-GB') : 'الموبايل مش مربوط بالمحل');
    } catch (e) {
      setStatus('المزامنة فشلت، الأرقام ممكن تكون ناقصة');
    }
  }, []);
  useFocusEffect(useCallback(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]));
  if (!unlocked) return <Redirect href="/" />;

  const current = buckets(period);
  const shown = sales.filter((x) => x.created_at >= current[0].from && x.created_at < current.at(-1)!.to);
  const total = shown.reduce((n, x) => n + x.total, 0);
  const pieces = shown.reduce((n, x) => n + x.pieces, 0);
  const start = buckets(period, 1)[0].from, end = previousCutoff(period);
  const before = sales.reduce((n, x) => (x.created_at >= start && x.created_at < end ? n + x.total : n), 0);
  const change = before ? Math.round(((total - before) / before) * 100) : null;
  const bars = totals(shown, current);
  const max = Math.max(...bars, 1);
  const cancel = (sale: Sale) =>
    Alert.alert('إلغاء الفاتورة؟', `${sale.total / 100} جنيه`, [
      { text: 'رجوع' },
      { text: 'إلغاء الفاتورة', style: 'destructive', onPress: () => voidSale(sale.id).then(load) },
    ]);

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.title}>المبيعات</Text>
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        {periods.map((p) => (
          <Pressable key={p.key} onPress={() => setPeriod(p.key)}
            style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20,
              backgroundColor: period === p.key ? brand.colors.primary : brand.colors.soft }}>
            <Text style={{ color: period === p.key ? brand.colors.background : brand.colors.text }}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={s.card}>
        <Text style={s.title}>{total / 100} جنيه</Text>
        <Text style={s.muted}>{shown.length} فاتورة، {pieces} قطعة</Text>
        <Text style={[s.big, change !== null && change < 0 && { color: brand.colors.error }]}>
          {change === null ? 'مفيش مبيعات قبلها للمقارنة'
            : `${change >= 0 ? '▲ نمو' : '▼ هبوط'} ${Math.abs(change)}% عن الفترة اللي قبلها`}
        </Text>
      </View>
      <ScrollView horizontal contentContainerStyle={{ flexGrow: 1, alignItems: 'flex-end', gap: 4 }}>
        {bars.map((value, i) => (
          <View key={current[i].from} style={{ flex: 1, minWidth: 24, alignItems: 'center' }}>
            <View style={{ height: Math.round((value / max) * 120), width: 16, borderRadius: 4,
              backgroundColor: brand.colors.primary }} />
            <Text style={{ fontSize: 9, color: brand.colors.muted }}>{current[i].label}</Text>
          </View>
        ))}
      </ScrollView>
      <Pressable onPress={load}><Text style={s.muted}>{status}</Text></Pressable>
      {shown.slice(0, 50).map((x) => (
        <Pressable key={x.id} style={s.card} onLongPress={() => isOwner() && cancel(x)}>
          <Text style={s.big}>{x.total / 100} جنيه</Text>
          <Text style={s.muted}>{x.pieces} قطعة، {new Date(x.created_at).toLocaleString('en-GB')}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export default withShell(Sales);
