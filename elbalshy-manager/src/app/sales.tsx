import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Item, listStock } from '../core/inventory';
import { addSale, CartLine, listSales, Sale, voidSale } from '../core/sales';
import { useSession } from '../core/session';
import { brand } from '../theme/brand';
import { s } from '../theme/common';

export default function Sales() {
  const { unlocked } = useSession();
  const [items, setItems] = useState<Item[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    Promise.all([listStock(), listSales()])
      .then(([stock, list]) => { setItems(stock); setSales(list); })
      .catch((e) => Alert.alert('خطأ', String(e)));
  }, []);
  useFocusEffect(load);
  if (!unlocked) return <Redirect href="/" />;

  const same = (a: CartLine, b: { productId: string; size: number }) =>
    a.productId === b.productId && a.size === b.size;

  function addToCart(item: Item, size: number, available: number) {
    if (busy) return;
    const key = { productId: item.id, size };
    const current = cart.find((l) => same(l, key))?.qty ?? 0;
    if (current >= available) return Alert.alert('مفيش كمية كفاية');
    const line = { ...key, qty: current + 1, price: item.price, name: `${item.model} - ${item.color}` };
    setCart(current ? cart.map((l) => (same(l, key) ? line : l)) : [...cart, line]);
  }

  const removeOne = (line: CartLine) => !busy &&
    setCart(cart.map((l) => (same(l, line) ? { ...l, qty: l.qty - 1 } : l)).filter((l) => l.qty > 0));

  async function confirm() {
    setBusy(true);
    try {
      await addSale(cart);
      setCart([]);
      load();
    } catch (e) {
      Alert.alert('البيع متسجلش', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const cancel = (sale: Sale) =>
    Alert.alert('إلغاء الفاتورة؟', `${sale.total / 100} جنيه`, [
      { text: 'رجوع' },
      { text: 'إلغاء الفاتورة', style: 'destructive',
        onPress: () => voidSale(sale.id).then(load).catch((e) => Alert.alert('خطأ', String(e))) },
    ]);

  const q = search.trim().toLowerCase();
  const shown = items.filter((i) => i.sizes.some((x) => x.qty > 0) &&
    `${i.model} ${i.color}`.toLowerCase().includes(q));
  const total = cart.reduce((n, l) => n + l.price * l.qty, 0);

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>المبيعات</Text>

      {cart.length > 0 && (
        <View style={s.card}>
          <Text style={s.big}>الفاتورة</Text>
          {cart.map((l) => (
            <Pressable key={`${l.productId}-${l.size}`} onPress={() => removeOne(l)}>
              <Text style={s.muted}>{l.name}، مقاس {l.size} × {l.qty} = {(l.price * l.qty) / 100} جنيه</Text>
            </Pressable>
          ))}
          <Text style={s.muted}>دوس على السطر علشان تنقص قطعة</Text>
          <Text style={s.big}>الإجمالي: {total / 100} جنيه</Text>
        </View>
      )}
      {cart.length > 0 && (
        <Pressable style={s.button} onPress={confirm} disabled={busy}>
          <Text style={s.buttonText}>تأكيد البيع</Text>
        </Pressable>
      )}

      <TextInput style={s.input} value={search} onChangeText={setSearch}
        placeholder="ابحث بالموديل أو اللون" placeholderTextColor={brand.colors.muted} />
      {shown.length === 0 && <Text style={s.muted}>مفيش بضاعة متاحة</Text>}
      {shown.map((i) => (
        <View key={i.id} style={s.card}>
          <Text style={s.big}>{i.model} - {i.color}</Text>
          <Text style={s.muted}>{i.category}، {i.price / 100} جنيه</Text>
          {i.sizes.filter((x) => x.qty > 0).map((x) => (
            <Pressable key={x.size} style={s.button} onPress={() => addToCart(i, x.size, x.qty)}>
              <Text style={s.buttonText}>مقاس {x.size} (متاح {x.qty})</Text>
            </Pressable>
          ))}
        </View>
      ))}

      <Text style={s.title}>آخر الفواتير</Text>
      {sales.length > 0 && <Text style={s.muted}>دوس مطولًا على الفاتورة علشان تلغيها</Text>}
      {sales.map((x) => (
        <Pressable key={x.id} style={s.card} onLongPress={() => cancel(x)}>
          <Text style={s.big}>{x.total / 100} جنيه</Text>
          <Text style={s.muted}>{x.pieces} قطعة، {new Date(x.created_at).toLocaleString('en-GB')}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
