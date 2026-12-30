import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text } from 'react-native';
import { getRole, Role } from '../core/role';
import { useSession } from '../core/session';
import { sync } from '../core/sync';
import { newerApk } from '../core/update';
import { brand } from '../theme/brand';
import { s } from '../theme/common';

const sections: { name: string; path?: '/sales' | '/inventory' | '/suppliers' | '/customers' | '/decisions'; roles: Role[] }[] = [
  { name: 'المبيعات', path: '/sales', roles: ['owner', 'department', 'cashier'] },
  { name: 'المرتجعات', roles: ['owner'] },
  { name: 'المخزون', path: '/inventory', roles: ['owner', 'department', 'cashier'] },
  { name: 'الموردين', path: '/suppliers', roles: ['owner', 'department'] },
  { name: 'العملاء', path: '/customers', roles: ['owner', 'support'] },
  { name: 'التقارير', roles: ['owner'] },
  { name: 'الإدارة', roles: ['owner'] },
  { name: 'اتخاذ القرارات', path: '/decisions', roles: ['owner'] },
];

export default function Dashboard() {
  const { unlocked, setUnlocked } = useSession();
  const [status, setStatus] = useState('');
  const [update, setUpdate] = useState<string | null>(null);
  useEffect(() => { newerApk().then(setUpdate).catch(() => {}); }, []);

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
      {!!update && (
        <Pressable style={s.button} onPress={() => Linking.openURL(update)}>
          <Text style={s.buttonText}>فيه تحديث جديد، دوس للتحميل</Text>
        </Pressable>
      )}
      {sections.filter((x) => x.roles.includes(getRole())).map(({ name, path }) => (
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
