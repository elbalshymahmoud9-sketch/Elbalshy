import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { isOwner, Role } from '../core/role';
import { useSession } from '../core/session';
import { supabase } from '../core/supabase';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

type Member = { user_id: string; email: string; role: Role };
type Login = { id: string; user_id: string; role: Role; platform: string; device: string; created_at: string };

const names: Record<Role, string> = { owner: 'مدير عام', department: 'رئيس قسم', cashier: 'كاشير', support: 'خدمة عملاء' };

function Accounts() {
  const { unlocked } = useSession();
  const [team, setTeam] = useState<Member[]>([]);
  const [logins, setLogins] = useState<Login[]>([]);
  const [status, setStatus] = useState('جاري التحميل...');

  const load = useCallback(async () => {
    const [members, events] = await Promise.all([
      supabase.rpc('team'),
      supabase.from('login_events').select('*').order('created_at', { ascending: false }).limit(50),
    ]);
    if (members.error || events.error) return setStatus('محتاج إنترنت');
    setTeam(members.data);
    setLogins(events.data);
    setStatus('');
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!unlocked || !isOwner()) return <Redirect href="/" />;

  async function change(user: string, role: Role) {
    const { error } = await supabase.rpc('set_member_role', { p_user: user, p_role: role });
    if (error) return setStatus(error.message);
    load();
  }

  const email = (id: string) => team.find((m) => m.user_id === id)?.email ?? '';

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.title}>الحسابات والصلاحيات</Text>
      {!!status && <Text style={s.muted}>{status}</Text>}
      {team.map((m) => (
        <View key={m.user_id} style={s.card}>
          <Text style={s.big}>{m.email}</Text>
          <Text style={s.muted}>الدور: {names[m.role]}</Text>
          {m.role !== 'owner' && (['department', 'cashier', 'support'] as const).filter((r) => r !== m.role).map((r) => (
            <Pressable key={r} style={s.button} onPress={() => change(m.user_id, r)}>
              <Text style={s.buttonText}>خليه {names[r]}</Text>
            </Pressable>
          ))}
        </View>
      ))}
      <Text style={s.big}>آخر عمليات الدخول</Text>
      {logins.length === 0 && !status && <Text style={s.muted}>لسه مفيش</Text>}
      {logins.map((x) => (
        <View key={x.id} style={s.card}>
          <Text style={s.big}>{email(x.user_id)}</Text>
          <Text style={s.muted}>{names[x.role]}، {x.platform === 'android' ? 'موبايل' : 'ويندوز'} {x.device}</Text>
          <Text style={s.muted}>{new Date(x.created_at).toLocaleString('en-GB')}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

export default withShell(Accounts);
