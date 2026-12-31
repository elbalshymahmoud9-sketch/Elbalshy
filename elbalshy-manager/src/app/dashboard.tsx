import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { getRole } from '../core/role';
import { salesSince } from '../core/sales';
import { useSession } from '../core/session';
import { sync } from '../core/sync';
import { newerApk } from '../core/update';
import { brand } from '../theme/brand';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

function Dashboard() {
  const { unlocked } = useSession();
  const [status, setStatus] = useState('');
  const [today, setToday] = useState({ total: 0, count: 0 });
  const [update, setUpdate] = useState<string | null>(null);
  useEffect(() => { newerApk().then(setUpdate).catch(() => {}); }, []);

  const refresh = useCallback(() => {
    if (!unlocked) return;
    setStatus('جاري المزامنة...');
    const show = () => salesSince(new Date().setHours(0, 0, 0, 0))
      .then((list) => setToday({ total: list.reduce((n, x) => n + x.total, 0), count: list.length }));
    show().catch(() => {});
    sync()
      .then((linked) => { show().catch(() => {}); return linked; })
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
      {getRole() !== 'support' && (
        <View style={s.card}>
          <Text style={s.muted}>مبيعات النهارده</Text>
          <Text style={s.title}>{today.total / 100} جنيه</Text>
          <Text style={s.muted}>{today.count} فاتورة</Text>
        </View>
      )}
      <Text style={s.muted}>اختار من القائمة اللي على اليمين</Text>
    </ScrollView>
  );
}

export default withShell(Dashboard);
