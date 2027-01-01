import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Role, setRole } from './role';
import { supabase } from './supabase';
import { sync } from './sync';

// سر الجهاز: كود الموظف ما بيشتغلش غير على موبايل المدير فعّله
const DEVICE = 'device_secret';
const STAFF = 'staff';

export const isEnrolled = async () => (await SecureStore.getItemAsync(DEVICE)) !== null;

export async function enrollDevice() {
  if (await isEnrolled()) return;
  const { data } = await supabase.rpc('register_device', { p_name: Device.modelName ?? '' });
  if (data) await SecureStore.setItemAsync(DEVICE, data);
}

export const isStaffSession = () => localStorage.getItem(STAFF) === '1';
export const clearStaffSession = () => localStorage.removeItem(STAFF);

export async function staffCall(body: object) {
  const { data, error } = await supabase.functions.invoke('staff', { body });
  if (error) throw new Error('محتاج إنترنت');
  if (data.error) throw new Error(data.error);
  return data;
}

export async function staffLogin(code: string) {
  await sync().catch(() => {});
  const device = await SecureStore.getItemAsync(DEVICE);
  const session = await staffCall({ action: 'login', device, code });
  const set = await supabase.auth.setSession(session);
  if (set.error) throw new Error('محتاج إنترنت');
  const { data } = await supabase.from('members').select('role').single();
  if (!data) throw new Error('محتاج إنترنت');
  setRole(data.role as Role);
  localStorage.setItem(STAFF, '1');
}
