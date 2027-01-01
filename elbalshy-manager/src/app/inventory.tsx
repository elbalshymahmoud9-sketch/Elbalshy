import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Item, listStock, voidLastReceipt } from '../core/inventory';
import { isOwner } from '../core/role';
import { useSession } from '../core/session';
import { sync } from '../core/sync';
import { brand } from '../theme/brand';
import { withShell } from '../theme/shell';

const c = brand.colors;
// المقاس اللي فاضل منه الرقم ده أو أقل بيطلع في النواقص
const LOW = 2;

function Inventory() {
  const { unlocked } = useSession();
  const [items, setItems] = useState<Item[]>([]);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState('');

  const load = useCallback(() => {
    const show = () => listStock().then(setItems).catch((e) => Alert.alert('خطأ', String(e)));
    show();
    sync().then(show).catch(() => {});
  }, []);
  useFocusEffect(load);

  if (!unlocked) return <Redirect href="/" />;

  const shown = items.filter((i) => `${i.model} ${i.color}`.toLowerCase().includes(search.trim().toLowerCase()));

  const categories = [...new Set(items.map((i) => i.category))].map((name) => ({
    name,
    qty: items.filter((i) => i.category === name)
      .reduce((n, i) => n + i.sizes.reduce((m, x) => m + x.qty, 0), 0),
  }));
  const max = Math.max(...categories.map((x) => x.qty), 1);
  const low = items.flatMap((i) => i.sizes.filter((x) => x.qty <= LOW)
    .map((x) => ({ key: `${i.id}|${x.size}`, text: `${i.model} - ${i.color}، مقاس ${x.size}: ${x.qty <= 0 ? 'خلص' : `فاضل ${x.qty}`}` })));

  const cancel = (i: Item) =>
    Alert.alert('إلغاء آخر تسجيل؟', `${i.model} ${i.color}`, [
      { text: 'رجوع' },
      { text: 'إلغاء التسجيل', style: 'destructive',
        onPress: () => voidLastReceipt(i.id).then(load).catch((e) => Alert.alert('خطأ', String(e))) },
    ]);

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.title}>المخزون</Text>
      <TextInput style={s.search} value={search} onChangeText={setSearch}
        placeholder="ابحث بالموديل أو اللون" placeholderTextColor={c.muted} />
      {items.length === 0 && <Text style={s.muted}>مفيش بضاعة لعرضها. التوريد بيتسجل من جهاز الويندوز</Text>}
      {categories.map((x) => {
        const expanded = open === x.name || !!search.trim();
        const models = shown.filter((i) => i.category === x.name);
        if (search.trim() && !models.length) return null;
        return (
          <View key={x.name} style={{ gap: 8 }}>
            <Pressable onPress={() => setOpen(open === x.name ? '' : x.name)}>
              <Text style={s.name}>{expanded ? '▼' : '◀'} {x.name}: {x.qty} قطعة</Text>
              <View style={{ height: 10, borderRadius: 5, backgroundColor: c.primary,
                width: `${Math.max(0, Math.round((x.qty / max) * 100))}%`, alignSelf: 'flex-end' }} />
            </Pressable>
            {expanded && models.map((i) => (
              <Pressable key={i.id} style={s.row} onLongPress={() => isOwner() && cancel(i)}>
                <Text style={s.name}>{i.model} - {i.color}</Text>
                <Text style={s.name}>الكود: {i.code ?? 'بعد المزامنة'}</Text>
                <Text style={s.muted}>سعر البيع {i.price / 100} جنيه</Text>
                <Text style={s.muted}>الإجمالي: {i.sizes.reduce((n, y) => n + y.qty, 0)} قطعة</Text>
                <Text style={s.sizes}>{i.sizes.map((y) => `مقاس ${y.size}: ${y.qty}`).join('\n')}</Text>
              </Pressable>
            ))}
          </View>
        );
      })}
      {low.length > 0 && (
        <View style={s.row}>
          <Text style={[s.name, { color: c.error }]}>تحذير النواقص ({low.length})</Text>
          {low.map((x) => <Text key={x.key} style={s.sizes}>{x.text}</Text>)}
        </View>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 12, paddingBottom: 60, gap: 12 },
  title: { fontSize: 30, color: c.text, textAlign: 'center' },
  search: { borderBottomWidth: 1, borderColor: c.primary, padding: 10, textAlign: 'center', color: c.text },
  row: { backgroundColor: c.soft, borderRadius: 16, padding: 16, alignItems: 'center', gap: 4 },
  name: { fontSize: 19, color: c.text },
  muted: { color: c.muted, textAlign: 'center' },
  sizes: { color: c.text, textAlign: 'center', lineHeight: 22 },
});

export default withShell(Inventory);
