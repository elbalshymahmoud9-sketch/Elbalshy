// Staff accounts and code login. JWT verification is off at the gateway because 'login' comes from a signed-out
// phone: it is guarded by the device secret and an attempt limit. Every other action checks the owner's token.
import { createClient } from 'npm:@supabase/supabase-js@2';

const url = Deno.env.get('SUPABASE_URL')!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, opts);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (error: string) => reply({ error });

const sha256 = async (text: string) => Array.from(
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
  (b) => b.toString(16).padStart(2, '0')).join('');

const newCode = () => 100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
const roles = ['cashier', 'department', 'support'];

async function login(device: string, code: string) {
  const hash = await sha256(device);
  const attempt = await admin.rpc('device_attempt', { p_hash: hash });
  if (attempt.error) return fail('حصل خطأ، جرب تاني');
  if (!attempt.data) return fail('الجهاز ده مش مفعّل، أو اتقفل ربع ساعة بعد محاولات غلط');
  if (!/^\d{6}$/.test(code)) return fail('كود الموظف ٦ أرقام');
  const { data: employee } = await admin.from('employees').select('user_id')
    .eq('tenant_id', attempt.data).eq('code', Number(code)).eq('active', true).not('user_id', 'is', null).maybeSingle();
  if (!employee) return fail('الكود غلط، أو الموظف ملوش دخول على التطبيق');
  const { data: user } = await admin.auth.admin.getUserById(employee.user_id);
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: user.user!.email! });
  if (link.error) return fail('حصل خطأ، جرب تاني');
  const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, opts);
  const session = await anon.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: 'email' });
  if (session.error || !session.data.session) return fail('حصل خطأ، جرب تاني');
  await admin.from('devices').update({ tries: 0, locked_until: null }).eq('secret_hash', hash);
  const { access_token, refresh_token } = session.data.session;
  return reply({ access_token, refresh_token });
}

// makes the login account match the employee: present with the right role, or removed
async function syncAccount(e: { id: string; tenant_id: string; app_role: string | null; active: boolean; user_id: string | null }) {
  if (!e.active || !e.app_role) {
    if (!e.user_id) return;
    const gone = await admin.auth.admin.deleteUser(e.user_id);
    if (gone.error) throw gone.error;
    return;
  }
  let user = e.user_id;
  if (!user) {
    const made = await admin.auth.admin.createUser({
      email: `emp-${e.id}@staff.elbalshy.local`, password: crypto.randomUUID() + crypto.randomUUID(), email_confirm: true,
    });
    if (made.error) throw made.error;
    user = made.data.user.id;
  }
  const member = await admin.from('members').upsert({ user_id: user, tenant_id: e.tenant_id, role: e.app_role });
  if (member.error) throw member.error;
  const linked = await admin.from('employees').update({ user_id: user }).eq('id', e.id);
  if (linked.error) throw linked.error;
}

async function save(tenant: string, body: Record<string, unknown>) {
  const name = String(body.name ?? '').trim().slice(0, 100);
  const job = String(body.job ?? '').trim().slice(0, 100);
  const salary = Number(body.salary);
  const app_role = roles.includes(String(body.app_role)) ? String(body.app_role) : null;
  const active = body.active !== false;
  if (!name || !Number.isInteger(salary) || salary < 0) return fail('اكتب الاسم والراتب');
  const values = { name, job, salary, app_role, active };
  const query = body.id
    ? admin.from('employees').update(values).eq('id', String(body.id)).eq('tenant_id', tenant)
    : admin.from('employees').insert({ ...values, tenant_id: tenant });
  const { data, error } = await query.select('id, tenant_id, code, app_role, active, user_id').single();
  if (error) return fail(error.message);
  await syncAccount(data);
  return reply({ id: data.id, code: data.code });
}

async function recode(tenant: string, id: string) {
  for (let i = 0; i < 5; i++) {
    const { data, error } = await admin.from('employees').update({ code: newCode() })
      .eq('id', id).eq('tenant_id', tenant).select('code, user_id').single();
    if (error) continue;
    // sessions opened with the old code are closed by replacing the account
    if (data.user_id) {
      const gone = await admin.auth.admin.deleteUser(data.user_id);
      if (gone.error) return fail(gone.error.message);
      const { data: e } = await admin.from('employees').select('id, tenant_id, app_role, active, user_id').eq('id', id).single();
      await syncAccount(e!);
    }
    return reply({ id, code: data.code });
  }
  return fail('متغيرش الكود، جرب تاني');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json();
    if (body.action === 'login') return await login(String(body.device ?? ''), String(body.code ?? ''));

    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const { data: auth } = await admin.auth.getUser(token);
    if (!auth.user) return fail('سجل دخول الأول');
    const { data: me } = await admin.from('members').select('tenant_id, role').eq('user_id', auth.user.id).maybeSingle();
    if (me?.role !== 'owner') return fail('المدير العام بس');
    if (body.action === 'save') return await save(me.tenant_id, body);
    if (body.action === 'recode') return await recode(me.tenant_id, String(body.id));
    return fail('طلب غير معروف');
  } catch (e) {
    console.error(e);
    return fail('حصل خطأ، جرب تاني');
  }
});
