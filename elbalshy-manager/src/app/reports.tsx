import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { isOwner } from '../core/role';
import { useSession } from '../core/session';
import { supabase } from '../core/supabase';
import { sync } from '../core/sync';
import { brand } from '../theme/brand';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

type Product = { id: string; model: string; color: string; category: string; in_stock: number; sold_30d: number };
type Summary = {
  sales_egp: { last_7_days: number; last_30_days: number; previous_30_days: number; invoices_30_days: number };
  refunds_30_days_egp: number;
  products: Product[];
  customers: { total: number; repeat: number; away_over_60_days: number };
};

function Reports() {
  const { unlocked } = useSession();
  const [data, setData] = useState<Summary | null>(null);
  const [status, setStatus] = useState('جاري التحميل...');

  useFocusEffect(useCallback(() => {
    sync().catch(() => {}).then(() => supabase.rpc('store_summary')).then(({ data, error }) => {
      if (error || !data) return setStatus('محتاج إنترنت وربط الموبايل بالمحل');
      setData(data);
      setStatus('');
    });
  }, []));
  if (!unlocked || !isOwner()) return <Redirect href="/" />;

  const categories = data ? [...new Set(data.products.map((p) => p.category))].map((name) => {
    const list = data.products.filter((p) => p.category === name);
    return { name, sold: list.reduce((n, p) => n + p.sold_30d, 0), stock: list.reduce((n, p) => n + p.in_stock, 0) };
  }).sort((a, b) => b.sold - a.sold) : [];
  const max = Math.max(...categories.map((x) => x.sold), 1);
  const top = data ? data.products.filter((p) => p.sold_30d > 0).sort((a, b) => b.sold_30d - a.sold_30d).slice(0, 5) : [];
  const slow = data ? data.products.filter((p) => p.sold_30d === 0 && p.in_stock > 0).slice(0, 5) : [];
  const sales = data?.sales_egp;
  const change = sales?.previous_30_days
    ? Math.round(((sales.last_30_days - sales.previous_30_days) / sales.previous_30_days) * 100) : null;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.title}>التقارير</Text>
      {!!status && <Text style={s.muted}>{status}</Text>}
      {data && sales && (
        <>
          <View style={s.card}>
            <Text style={s.big}>آخر ٣٠ يوم: {sales.last_30_days} جنيه</Text>
            <Text style={s.muted}>{sales.invoices_30_days} فاتورة، آخر ٧ أيام: {sales.last_7_days} جنيه</Text>
            <Text style={s.muted}>المرتجعات: {data.refunds_30_days_egp} جنيه</Text>
            {change !== null && <Text style={s.big}>{change >= 0 ? '▲ نمو' : '▼ هبوط'} {Math.abs(change)}%</Text>}
          </View>
          <Text style={s.big}>نشاط الأقسام (قطع مباعة في ٣٠ يوم)</Text>
          {categories.map((x) => (
            <View key={x.name}>
              <Text style={s.muted}>{x.name}: اتباع {x.sold}، فاضل {x.stock}</Text>
              <View style={{ height: 10, borderRadius: 5, backgroundColor: brand.colors.primary,
                width: `${Math.round((x.sold / max) * 100)}%`, alignSelf: 'flex-end' }} />
            </View>
          ))}
          {categories.length > 1 && (
            <Text style={s.muted}>محتاج دعاية أكتر: {categories[categories.length - 1].name}</Text>
          )}
          <View style={s.card}>
            <Text style={s.big}>الأكثر مبيعًا</Text>
            {top.length === 0 && <Text style={s.muted}>لسه مفيش مبيعات</Text>}
            {top.map((p) => <Text key={p.id} style={s.muted}>{p.model} - {p.color}: {p.sold_30d}</Text>)}
          </View>
          <View style={s.card}>
            <Text style={s.big}>ما اتباعش في ٣٠ يوم</Text>
            {slow.map((p) => <Text key={p.id} style={s.muted}>{p.model} - {p.color}: فاضل {p.in_stock}</Text>)}
          </View>
          <View style={s.card}>
            <Text style={s.big}>العملاء: {data.customers.total}</Text>
            <Text style={s.muted}>رجعوا تاني: {data.customers.repeat}، غايبين: {data.customers.away_over_60_days}</Text>
          </View>
        </>
      )}
    </ScrollView>
  );
}

export default withShell(Reports);
