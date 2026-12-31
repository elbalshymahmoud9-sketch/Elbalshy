import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput } from 'react-native';
import { addStock, addToProduct } from '../core/inventory';
import { isOwner } from '../core/role';
import { useSession } from '../core/session';
import { brand } from '../theme/brand';
import { withShell } from '../theme/shell';

const c = brand.colors;
const num = (v: string) =>
  Number(v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').trim());

function AddStock() {
  const { unlocked } = useSession();
  const [f, setF] = useState({ supplier: '', model: '', color: '', cost: '', price: '', from: '', to: '', code: '' });
  const [old, setOld] = useState(false);
  const [category, setCategory] = useState('');
  const [qty, setQty] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  if (!unlocked || !isOwner()) return <Redirect href="/" />;

  const from = num(f.from), to = num(f.to);
  const sizes = Number.isInteger(from) && Number.isInteger(to) && from >= 15 && to <= 50 && to >= from
    ? Array.from({ length: to - from + 1 }, (_, i) => from + i) : [];

  const input = (key: keyof typeof f, label: string, numeric = false) => (
    <TextInput style={s.input} value={f[key]} placeholder={label} placeholderTextColor={c.muted}
      keyboardType={numeric ? 'numeric' : 'default'}
      onChangeText={(v) => setF((old) => ({ ...old, [key]: v }))} />
  );

  async function save() {
    const supplier = f.supplier.trim(), model = f.model.trim(), color = f.color.trim();
    const cost = Math.round(num(f.cost) * 100), price = Math.round(num(f.price) * 100);
    const lines = sizes.map((size) => ({ size, qty: num(qty[size] ?? '') }));
    const code = num(f.code);
    if (old && !(code > 0)) return Alert.alert('اكتب كود الصنف');
    if (!old && (!supplier || !model || !color || !category)) return Alert.alert('كمّل البيانات');
    if (!old && (!(cost > 0) || !(price > 0))) return Alert.alert('اكتب سعر الشراء وسعر البيع');
    if (lines.some((l) => !Number.isInteger(l.qty) || l.qty < 0) || !lines.some((l) => l.qty > 0))
      return Alert.alert('راجع المقاسات والكميات');
    setBusy(true);
    try {
      const filled = lines.filter((l) => l.qty > 0);
      if (old) await addToProduct(code, supplier, filled);
      else await addStock({ supplier, category, model, color, cost, price, lines: filled });
      router.back();
    } catch (e) {
      Alert.alert('البضاعة متسجلتش', String(e));
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={s.screen} behavior="padding">
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Text style={s.title}>إضافة بضاعة</Text>
        <Text style={s.text}>مخزون قديم؟ (صنف متسجل قبل كده) {old ? 'أيوه' : 'لا'}</Text>
        <Switch style={{ alignSelf: 'center' }} value={old} onValueChange={setOld} />
        {input('supplier', old ? 'المورد (سيبه فاضي لو مش هتتحسب على حد)' : 'المورد')}
        {old ? input('code', 'كود الصنف', true) : (
          <>
            {['رجالي', 'حريمي', 'أطفالي'].map((x) => (
              <Pressable key={x} style={[s.chip, category === x && s.chipOn]} onPress={() => setCategory(x)}>
                <Text style={category === x ? s.buttonText : s.text}>{x}</Text>
              </Pressable>
            ))}
            {input('model', 'الموديل')}
            {input('color', 'اللون')}
            {input('cost', 'سعر شراء القطعة', true)}
            {input('price', 'سعر بيع القطعة', true)}
          </>
        )}
        {input('from', 'من مقاس', true)}
        {input('to', 'إلى مقاس', true)}
        {sizes.map((size) => (
          <TextInput key={size} style={s.input} keyboardType="numeric" value={qty[size] ?? ''}
            placeholder={`كمية مقاس ${size}`} placeholderTextColor={c.muted}
            onChangeText={(v) => setQty((old) => ({ ...old, [size]: v }))} />
        ))}
        <Pressable style={s.button} onPress={save} disabled={busy}>
          <Text style={s.buttonText}>حفظ البضاعة</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 12, paddingBottom: 80, gap: 12 },
  title: { fontSize: 28, color: c.text, textAlign: 'center' },
  input: { borderBottomWidth: 1, borderColor: c.primary, padding: 10, textAlign: 'center', color: c.text, fontSize: 16 },
  chip: { backgroundColor: c.soft, borderRadius: 30, padding: 11, alignItems: 'center' },
  chipOn: { backgroundColor: c.primary },
  text: { color: c.text },
  button: { backgroundColor: c.primary, borderRadius: 30, padding: 15, alignItems: 'center', marginTop: 10 },
  buttonText: { color: c.background, fontSize: 16 },
});

export default withShell(AddStock);
