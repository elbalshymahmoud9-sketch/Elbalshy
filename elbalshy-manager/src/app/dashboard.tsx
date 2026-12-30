import { Redirect, router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSession } from '../core/session';
import { brand, rtlAlign, rtlRow } from '../theme/brand';

const c = brand.colors;
const sections = ['المبيعات', 'المرتجعات', 'المخزون', 'الموردين',
  'العملاء', 'التقارير', 'الإدارة', 'اتخاذ القرارات'];

export default function Dashboard() {
  const { unlocked, setUnlocked } = useSession();
  if (!unlocked) return <Redirect href="/" />;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.title}>{brand.storeName}</Text>
      {sections.map((name) => (
        <View key={name} style={s.row}>
          <Text style={s.name}>{name}</Text>
          <Text style={s.soon}>قريبًا</Text>
        </View>
      ))}
      <Pressable style={s.lock} onPress={() => { setUnlocked(false); router.replace('/'); }}>
        <Text style={s.name}>قفل التطبيق</Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: 24, paddingTop: 70, paddingBottom: 48 },
  title: { fontSize: 32, fontWeight: '300', color: c.text, textAlign: rtlAlign, marginBottom: 18 },
  row: { flexDirection: rtlRow, justifyContent: 'space-between', paddingVertical: 18,
    borderBottomWidth: 1, borderColor: c.soft },
  name: { fontSize: 18, color: c.text },
  soon: { fontSize: 13, color: c.muted },
  lock: { marginTop: 28, padding: 14, borderRadius: 30, backgroundColor: c.soft, alignItems: 'center' },
});
