import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const KEY = 'manager_auth';

type Auth = { salt: string; hash: string; tries: number; lockedUntil: number };

const hashOf = (password: string, salt: string) =>
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, salt + password);

async function load(): Promise<Auth | null> {
  const raw = await SecureStore.getItemAsync(KEY);
  return raw ? (JSON.parse(raw) as Auth) : null;
}

const save = (a: Auth) => SecureStore.setItemAsync(KEY, JSON.stringify(a));

export async function hasPassword() {
  return (await load()) !== null;
}

export async function createPassword(password: string) {
  if (password.length < 6) throw new Error('كلمة المرور 6 حروف أو أرقام على الأقل');
  if (await load()) throw new Error('فيه كلمة مرور متسجلة بالفعل');
  const salt = Crypto.randomUUID();
  await save({ salt, hash: await hashOf(password, salt), tries: 0, lockedUntil: 0 });
}

export async function checkPassword(password: string) {
  const a = await load();
  if (!a) throw new Error('مفيش كلمة مرور متسجلة');
  const wait = Math.ceil((a.lockedUntil - Date.now()) / 1000);
  if (wait > 0) throw new Error(`محاولات كتير، استنى ${wait} ثانية`);
  if ((await hashOf(password, a.salt)) === a.hash) {
    await save({ ...a, tries: 0, lockedUntil: 0 });
    return;
  }
  const tries = a.tries + 1;
  const locked = tries >= 5;
  await save({ ...a, tries: locked ? 0 : tries, lockedUntil: locked ? Date.now() + 30000 : 0 });
  throw new Error(locked ? 'محاولات كتير، استنى 30 ثانية' : 'كلمة المرور غلط');
}

// بعد الدخول بحساب تاني، كلمة مرور التطبيق بتتعمل من جديد
export const resetPassword = () => SecureStore.deleteItemAsync(KEY);
