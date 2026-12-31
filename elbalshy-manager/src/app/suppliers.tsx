import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput } from 'react-native';
import { useSession } from '../core/session';
import { allLines, balance, Line } from '../core/suppliers';
import { brand } from '../theme/brand';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

function Suppliers() {
  const { unlocked } = useSession();
  const [lines, setLines] = useState<Line[]>([]);
  const [name, setName] = useState('');
  useFocusEffect(useCallback(() => {
    allLines().then(setLines).catch((e) => Alert.alert('خطأ', String(e)));
  }, []));
  if (!unlocked) return <Redirect href="/" />;

  const names = [...new Set(lines.map((l) => l.supplier))];
  const open = (n: string) => router.push({ pathname: '/supplier', params: { name: n } });

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>الموردين</Text>
      <TextInput style={s.input} value={name} onChangeText={setName}
        placeholder="اسم مورد" placeholderTextColor={brand.colors.muted} />
      <Pressable style={s.button} onPress={() => name.trim() && open(name.trim())}>
        <Text style={s.buttonText}>فتح ملف المورد</Text>
      </Pressable>
      {names.map((n) => (
        <Pressable key={n} style={s.card} onPress={() => open(n)}>
          <Text style={s.big}>{n}</Text>
          <Text style={s.muted}>المتبقي: {balance(lines.filter((l) => l.supplier === n)) / 100} جنيه</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export default withShell(Suppliers);
