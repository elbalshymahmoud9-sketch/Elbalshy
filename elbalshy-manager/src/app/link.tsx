import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput } from 'react-native';
import { useSession } from '../core/session';
import { supabase } from '../core/supabase';
import { s } from '../theme/common';
import { withShell } from '../theme/shell';

function Link() {
  const { unlocked } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [show, setShow] = useState(false);
  if (!unlocked) return <Redirect href="/" />;

  async function link() {
    setError('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return setError(error.message === 'Invalid login credentials' ? 'الإيميل أو الباسورد غلط'
      : 'الربط فشل، اتأكد من الإنترنت: ' + error.message);
    router.back();
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>ربط الموبايل بالمحل</Text>
      <Text style={s.muted}>اكتب إيميل وباسورد الحساب اللي اتعمل في Supabase، مش كلمة مرور فتح التطبيق</Text>
      <TextInput style={s.input} value={email} onChangeText={setEmail} placeholder="الإيميل"
        autoCapitalize="none" keyboardType="email-address" />
      <TextInput style={s.input} value={password} onChangeText={setPassword}
        placeholder="كلمة مرور الحساب" secureTextEntry={!show} autoCapitalize="none" />
      <Pressable onPress={() => setShow(!show)}>
        <Text style={s.muted}>{show ? 'إخفاء الباسورد' : 'إظهار الباسورد'}</Text>
      </Pressable>
      <Pressable style={s.button} onPress={link}><Text style={s.buttonText}>ربط</Text></Pressable>
      {!!error && <Text style={s.muted}>{error}</Text>}
    </ScrollView>
  );
}

export default withShell(Link);
