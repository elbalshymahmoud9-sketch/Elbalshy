import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { checkPassword, createPassword, hasPassword } from '../core/auth';
import { useSession } from '../core/session';
import { brand } from '../theme/brand';

const c = brand.colors;

export default function Login() {
  const { setUnlocked } = useSession();
  const [firstRun, setFirstRun] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    hasPassword()
      .then((exists) => setFirstRun(!exists))
      .catch(() => setError('تعذر قراءة بيانات الدخول'));
  }, []);

  async function submit() {
    if (busy || firstRun === null) return;
    setError('');
    if (firstRun && password !== confirm) return setError('الكلمتين مش زي بعض');
    setBusy(true);
    try {
      if (firstRun) await createPassword(password);
      else await checkPassword(password);
      setFirstRun(false);
      setPassword('');
      setConfirm('');
      setUnlocked(true);
      router.replace('/dashboard');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حصل خطأ');
    } finally {
      setBusy(false);
    }
  }

  const field = (value: string, onChange: (v: string) => void, label: string) => (
    <TextInput style={s.input} value={value} onChangeText={onChange} placeholder={label}
      placeholderTextColor={c.muted} secureTextEntry autoCapitalize="none" />
  );

  return (
    <KeyboardAvoidingView style={s.screen} behavior="padding">
      <View style={s.header}>
        <Text style={s.name}>{brand.storeName}</Text>
        <Text style={s.tagline}>{brand.tagline}</Text>
      </View>
      {firstRun !== null && (
        <View style={s.form}>
          <Text style={s.title}>{firstRun ? 'اعمل كلمة مرور المدير' : 'دخول المدير'}</Text>
          {field(password, setPassword, 'كلمة المرور')}
          {firstRun && field(confirm, setConfirm, 'اكتبها تاني')}
          <Pressable style={s.button} onPress={submit} disabled={busy}>
            <Text style={s.buttonText}>{firstRun ? 'حفظ ودخول' : 'دخول'}</Text>
          </Pressable>
        </View>
      )}
      {!!error && <Text style={s.error}>{error}</Text>}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.background },
  header: { backgroundColor: c.soft, alignItems: 'center', paddingTop: 100, paddingBottom: 50,
    borderBottomLeftRadius: 120, borderBottomRightRadius: 120 },
  name: { fontSize: 42, fontWeight: '300', color: c.text },
  tagline: { fontSize: 16, color: c.muted, marginTop: 6 },
  form: { padding: 28, gap: 14 },
  title: { fontSize: 20, color: c.text, textAlign: 'center' },
  input: { borderBottomWidth: 1.5, borderColor: c.primary, fontSize: 18,
    paddingVertical: 12, color: c.text, textAlign: 'center' },
  button: { backgroundColor: c.primary, borderRadius: 30, padding: 16, alignItems: 'center' },
  buttonText: { color: c.background, fontSize: 17, fontWeight: '600' },
  error: { color: c.error, textAlign: 'center', padding: 12 },
});