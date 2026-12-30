import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text } from 'react-native';
import { useSession } from '../core/session';
import { sync } from '../core/sync';
import { brand } from '../theme/brand';
import { s } from '../theme/common';

const sections = [['المبيعات', '/sales'], ['المرتجعات'], ['المخزون', '/inventory'], ['الموردين', '/suppliers'],
  ['العملاء'], ['التقارير'], ['الإدارة'], ['اتخاذ القرارات']] as const;

export default function Dashboard() {
  const { unlocked, setUnlocked } = useSession();
  const [status, setStatus] = useState('');

  const refresh = useCallback(() => {
    if (!unlocked) return;
    setStatus('جاري المزامنة...');
    sync()
      .then((linked) => setStatus(linked ? 'تمت المزامنة' : 'اضغط هنا لربط الموبايل بالمحل'))
      .catch((e) => setStatus('المزامنة فشلت: ' + e.message));
  }, [unlocked]);
  useFocusEffect(refresh);
  if (!unlocked) return <Redirect href="/" />;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.title}>{brand.storeName}</Text>
      <Pressable onPress={() => (status.startsWith('اضغط') ? router.push('/link') : refresh())}>
        <Text style={s.muted}>{status}</Text>
      </Pressable>
      {sections.map(([name, path]) => (
        <Pressable key={name} style={s.card} onPress={() => path && router.push(path)}>
          <Text style={s.big}>{name}</Text>
          {!path && <Text style={s.muted}>قريبًا</Text>}
        </Pressable>
      ))}
      <Pressable style={s.button} onPress={() => { setUnlocked(false); router.replace('/'); }}>
        <Text style={s.buttonText}>قفل التطبيق</Text>
      </Pressable>
    </ScrollView>
  );
}
