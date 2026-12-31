import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, Text, TextInput } from 'react-native';
import { isOwner } from '../core/role';
import { useSession } from '../core/session';
import { addEntry, allLines, balance, Kind, Line, voidEntry } from '../core/suppliers';
import { brand } from '../theme/brand';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

const labels = { payment: 'دفعة', old: 'رصيد قديم', visit: 'زيارة', goods: 'بضاعة' };
const num = (v: string) =>
  Number(v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').trim());

function Supplier() {
  const { unlocked } = useSession();
  const { name } = useLocalSearchParams<{ name: string }>();
  const [lines, setLines] = useState<Line[]>([]);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [drawer, setDrawer] = useState(false);

  const load = useCallback(() => {
    allLines().then((all) => setLines(all.filter((l) => l.supplier === name)))
      .catch((e) => Alert.alert('خطأ', String(e)));
  }, [name]);
  useFocusEffect(load);
  if (!unlocked) return <Redirect href="/" />;

  async function add(kind: Kind) {
    const value = kind === 'visit' ? 0 : Math.round(num(amount) * 100);
    if (kind !== 'visit' && !(value > 0)) return Alert.alert('اكتب المبلغ');
    try {
      await addEntry(name, kind, value, note.trim(), kind === 'payment' && drawer);
      setAmount(''); setNote(''); setDrawer(false); load();
    } catch (e) { Alert.alert('متسجلش', String(e)); }
  }

  const cancel = (l: Line) => isOwner() && l.kind !== 'goods' &&
    Alert.alert('إلغاء الحركة دي؟', labels[l.kind], [
      { text: 'رجوع' },
      { text: 'إلغاء الحركة', style: 'destructive', onPress: () => voidEntry(l.id).then(load) },
    ]);

  const button = (label: string, kind: Kind) => (
    <Pressable style={s.button} onPress={() => add(kind)}>
      <Text style={s.buttonText}>{label}</Text>
    </Pressable>
  );

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>{name}</Text>
      <Text style={s.big}>المتبقي: {balance(lines) / 100} جنيه</Text>
      {isOwner() && (
        <>
          <TextInput style={s.input} value={amount} onChangeText={setAmount} keyboardType="numeric"
            placeholder="المبلغ" placeholderTextColor={brand.colors.muted} />
          <TextInput style={s.input} value={note} onChangeText={setNote}
            placeholder="ملاحظة" placeholderTextColor={brand.colors.muted} />
          <Text style={s.muted}>الدفعة من درج المحل؟ {drawer ? 'أيوه' : 'لا'}</Text>
          <Switch style={{ alignSelf: 'center' }} value={drawer} onValueChange={setDrawer} />
          {button('تسجيل دفعة', 'payment')}
          {button('تسجيل زيارة', 'visit')}
          {button('إضافة رصيد قديم عليّا', 'old')}
        </>
      )}
      {lines.map((l) => (
        <Pressable key={l.id} style={s.card} onLongPress={() => cancel(l)}>
          <Text style={s.big}>{labels[l.kind]}{l.kind !== 'visit' && `: ${l.amount / 100} جنيه`}</Text>
          {!!l.note && <Text style={s.muted}>{l.note}</Text>}
          {!!l.from_drawer && <Text style={s.muted}>من الدرج</Text>}
          <Text style={s.muted}>{new Date(l.created_at).toLocaleDateString('en-GB')}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export default withShell(Supplier);
