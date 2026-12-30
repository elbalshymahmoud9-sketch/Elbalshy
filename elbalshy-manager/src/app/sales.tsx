import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Sale, todaySales, voidSale } from '../core/sales';
import { useSession } from '../core/session';
import { sync } from '../core/sync';
import { s } from '../theme/common';

export default function Sales() {
  const { unlocked } = useSession();
  const [sales, setSales] = useState<Sale[]>([]);
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    try {
      setSales(await todaySales());
      setStatus('جاري المزامنة...');
      const linked = await sync();
      setSales(await todaySales());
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

  const total = sales.reduce((n, x) => n + x.total, 0);
  const pieces = sales.reduce((n, x) => n + x.pieces, 0);
  const cancel = (sale: Sale) =>
    Alert.alert('إلغاء الفاتورة؟', `${sale.total / 100} جنيه`, [
      { text: 'رجوع' },
      { text: 'إلغاء الفاتورة', style: 'destructive', onPress: () => voidSale(sale.id).then(load) },
    ]);

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.title}>مبيعات النهارده</Text>
      <View style={s.card}>
        <Text style={s.title}>{total / 100} جنيه</Text>
        <Text style={s.muted}>{sales.length} فاتورة، {pieces} قطعة</Text>
      </View>
      <Pressable onPress={load}><Text style={s.muted}>{status}</Text></Pressable>
      {sales.map((x) => (
        <Pressable key={x.id} style={s.card} onLongPress={() => cancel(x)}>
          <Text style={s.big}>{x.total / 100} جنيه</Text>
          <Text style={s.muted}>{x.pieces} قطعة، الساعة {new Date(x.created_at).toLocaleTimeString('en-GB')}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
