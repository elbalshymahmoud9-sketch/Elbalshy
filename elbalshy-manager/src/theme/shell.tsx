import { router, usePathname } from 'expo-router';
import { ComponentType } from 'react';
import { ImageBackground, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getRole, Role } from '../core/role';
import { useSession } from '../core/session';
import { brand, rtlRow } from './brand';

const c = brand.colors;
export const background = require('../../assets/images/background.jpg');

const sections = [
  { name: 'الرئيسية', icon: '🏠', path: '/dashboard', roles: ['owner', 'department', 'cashier', 'support'] },
  { name: 'المبيعات', icon: '💰', path: '/sales', roles: ['owner', 'department', 'cashier'] },
  { name: 'المخزون', icon: '📦', path: '/inventory', roles: ['owner', 'department', 'cashier'] },
  { name: 'الموردين', icon: '🚚', path: '/suppliers', roles: ['owner', 'department'] },
  { name: 'العملاء', icon: '👥', path: '/customers', roles: ['owner', 'support'] },
  { name: 'الموظفين', icon: '🪪', path: '/employees', roles: ['owner'] },
  { name: 'التسويق', icon: '📣', path: '/marketing', roles: ['owner'] },
  { name: 'التقارير', icon: '📊', path: '/reports', roles: ['owner'] },
  { name: 'القرارات', icon: '💡', path: '/decisions', roles: ['owner'] },
  { name: 'الحسابات', icon: '🔐', path: '/accounts', roles: ['owner'] },
] as const;

// القائمة على اليمين والتفاصيل جنبها
export function withShell(Screen: ComponentType) {
  return function Shell() {
    const path = usePathname();
    const { unlocked, setUnlocked } = useSession();
    if (!unlocked) return <Screen />;
    const active = (p: string) =>
      path === p || (p === '/suppliers' && path === '/supplier');

    return (
      <ImageBackground source={background} style={s.full}>
        <View style={s.row}>
          <ScrollView style={s.side} contentContainerStyle={s.sideContent}>
            {sections.filter((x) => (x.roles as readonly Role[]).includes(getRole())).map((x) => (
              <Pressable key={x.path} style={[s.item, active(x.path) && s.itemOn]} onPress={() => router.replace(x.path)}>
                <Text style={s.icon}>{x.icon}</Text>
                <Text style={[s.label, active(x.path) && s.labelOn]}>{x.name}</Text>
              </Pressable>
            ))}
            <Pressable style={s.item} onPress={() => { setUnlocked(false); router.replace('/'); }}>
              <Text style={s.icon}>🔒</Text>
              <Text style={s.label}>قفل</Text>
            </Pressable>
          </ScrollView>
          <View style={s.panel}><Screen /></View>
        </View>
      </ImageBackground>
    );
  };
}

const s = StyleSheet.create({
  full: { flex: 1 },
  row: { flex: 1, flexDirection: rtlRow, paddingTop: 40, paddingBottom: 24, gap: 8, paddingHorizontal: 8 },
  side: { width: 78, flexGrow: 0 },
  sideContent: { gap: 8, paddingBottom: 12 },
  item: { alignItems: 'center', paddingVertical: 10, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.14)' },
  itemOn: { backgroundColor: '#FFFFFF' },
  icon: { fontSize: 22 },
  label: { fontSize: 12, color: '#FFFFFF', marginTop: 2 },
  labelOn: { color: c.primary, fontWeight: '700' },
  panel: { flex: 1, borderRadius: 24, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.93)' },
});
