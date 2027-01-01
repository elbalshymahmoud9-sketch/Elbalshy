import { router } from 'expo-router';
import * as Device from 'expo-device';
import { useEffect, useState } from 'react';
import { ImageBackground, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { checkPassword, createPassword, hasPassword, resetPassword } from '../core/auth';
import { getRole, Role, setRole } from '../core/role';
import { clearStaffSession, enrollDevice, isEnrolled, isStaffSession, staffLogin } from '../core/staff';
import { useSession } from '../core/session';
import { supabase } from '../core/supabase';
import { brand } from '../theme/brand';
import { background } from '../theme/shell';

const c = brand.colors;

const roles: { key: Role; name: string }[] = [
  { key: 'owner', name: 'مدير عام' },
  { key: 'department', name: 'رئيس قسم' },
  { key: 'support', name: 'خدمة عملاء' },
];

// staff: كود الموظف، account: دخول بالإيميل، create: كلمة مرور التطبيق، unlock: فتح عادي
type Step = 'staff' | 'account' | 'create' | 'unlock';

export default function Login() {
  const { setUnlocked } = useSession();
  const [step, setStep] = useState<Step | null>(null);
  const [role, setChosen] = useState<Role>('owner');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [enrolled, setEnrolled] = useState(false);

  useEffect(() => {
    Promise.all([supabase.auth.getSession(), hasPassword(), isEnrolled()])
      .then(([{ data }, exists, known]) => {
        setEnrolled(known);
        if (isStaffSession() || (!data.session && known)) setStep('staff');
        else setStep(!data.session ? 'account' : exists ? 'unlock' : 'create');
      })
      .catch(() => setError('تعذر قراءة بيانات الدخول'));
  }, []);

  function go(next: Step) {
    setPassword('');
    setConfirm('');
    setError('');
    setStep(next);
  }

  async function signIn() {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'الإيميل أو الباسورد غلط' : 'محتاج إنترنت');
    const { data } = await supabase.from('members').select('role').single();
    if (data?.role !== role) {
      await supabase.auth.signOut({ scope: 'local' });
      throw new Error(`الحساب ده مش ${roles.find((r) => r.key === role)!.name}`);
    }
    setRole(role);
    clearStaffSession();
    await resetPassword();
    if (role === 'owner') await enrollDevice();
    setEnrolled(await isEnrolled());
    go('create');
  }

  async function submit() {
    if (busy || step === null) return;
    setError('');
    if (step === 'create' && password !== confirm) return setError('الكلمتين مش زي بعض');
    setBusy(true);
    try {
      if (step === 'account') return await signIn();
      if (step === 'staff') await staffLogin(password.trim());
      else {
        if (step === 'create') await createPassword(password);
        else await checkPassword(password);
        // موبايل المدير المربوط قبل كده بيتفعل من غير ما يدخل تاني
        if (getRole() === 'owner') await enrollDevice().catch(() => {});
        go('unlock');
      }
      setUnlocked(true);
      // سجل الدخول اللي بيراجعه المدير، ولو مفيش إنترنت بيتفوت
      supabase.rpc('record_login', { p_platform: 'android', p_device: Device.modelName ?? '' }).then(() => {});
      router.replace('/dashboard');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حصل خطأ');
    } finally {
      setBusy(false);
    }
  }

  const field = (value: string, onChange: (v: string) => void, label: string, secure = true) => (
    <TextInput style={s.input} value={value} onChangeText={onChange} placeholder={label}
      placeholderTextColor={c.muted} secureTextEntry={secure} autoCapitalize="none"
      keyboardType={secure ? 'default' : 'email-address'} />
  );

  return (
    <ImageBackground source={background} style={{ flex: 1 }}>
    <KeyboardAvoidingView style={s.screen} behavior="padding">
      <View style={s.header}>
        <Text style={s.name}>{brand.storeName}</Text>
        <Text style={s.tagline}>{brand.tagline}</Text>
      </View>
      {step !== null && (
        <View style={s.form}>
          <Text style={s.title}>
            {step === 'staff' ? 'دخول الموظف' : step === 'account' ? 'اختار دورك' : step === 'create' ? 'اعمل كلمة مرور للتطبيق' : 'دخول'}
          </Text>
          {step === 'account' && (
            <>
              <View style={s.roles}>
                {roles.map((r) => (
                  <Pressable key={r.key} style={[s.role, role === r.key && s.roleOn]} onPress={() => setChosen(r.key)}>
                    <Text style={role === r.key ? s.buttonText : s.roleText}>{r.name}</Text>
                  </Pressable>
                ))}
              </View>
              {field(email, setEmail, 'إيميل الحساب', false)}
            </>
          )}
          {step === 'staff'
            ? <TextInput style={s.input} value={password} onChangeText={setPassword} placeholder="كود الموظف (٦ أرقام)"
                placeholderTextColor={c.muted} secureTextEntry keyboardType="number-pad" maxLength={6} />
            : field(password, setPassword, step === 'account' ? 'باسورد الحساب' : 'كلمة مرور التطبيق')}
          {step === 'create' && field(confirm, setConfirm, 'اكتبها تاني')}
          <Pressable style={s.button} onPress={submit} disabled={busy}>
            <Text style={s.buttonText}>{step === 'create' ? 'حفظ ودخول' : 'دخول'}</Text>
          </Pressable>
          {(step === 'unlock' || step === 'staff') && (
            <Pressable onPress={() => go('account')}>
              <Text style={s.tagline}>{step === 'staff' ? 'دخول المدير بالإيميل' : 'دخول بحساب تاني'}</Text>
            </Pressable>
          )}
          {(step === 'unlock' || step === 'account') && enrolled && (
            <Pressable onPress={() => go('staff')}><Text style={s.tagline}>دخول موظف بالكود</Text></Pressable>
          )}
          {step === 'account' && !enrolled && (
            <Text style={s.tagline}>موبايل جديد؟ المدير يدخل بإيميله مرة واحدة، وبعدها الموظفين يدخلوا بالكود</Text>
          )}
        </View>
      )}
      {!!error && <Text style={s.error}>{error}</Text>}
    </KeyboardAvoidingView>
    </ImageBackground>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { backgroundColor: 'rgba(246,230,230,0.92)', alignItems: 'center', paddingTop: 100, paddingBottom: 50,
    borderBottomLeftRadius: 120, borderBottomRightRadius: 120 },
  name: { fontSize: 42, fontWeight: '300', color: c.text },
  tagline: { fontSize: 16, color: c.muted, marginTop: 6, textAlign: 'center' },
  form: { margin: 20, padding: 22, gap: 14, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.95)' },
  title: { fontSize: 20, color: c.text, textAlign: 'center' },
  input: { borderBottomWidth: 1.5, borderColor: c.primary, fontSize: 18,
    paddingVertical: 12, color: c.text, textAlign: 'center' },
  roles: { flexDirection: 'row', gap: 8 },
  role: { flex: 1, borderWidth: 1.5, borderColor: c.primary, borderRadius: 16, paddingVertical: 10, alignItems: 'center' },
  roleOn: { backgroundColor: c.primary },
  roleText: { color: c.primary },
  button: { backgroundColor: c.primary, borderRadius: 30, padding: 16, alignItems: 'center' },
  buttonText: { color: c.background, fontSize: 17, fontWeight: '600' },
  error: { color: c.error, textAlign: 'center', padding: 12, backgroundColor: c.background },
});