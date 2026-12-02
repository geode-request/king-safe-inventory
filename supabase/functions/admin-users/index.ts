// Supabase Edge Function: admin-users
// Only the Super Admin may call it. The caller's identity and role are verified
// server-side on every request. The service-role key exists ONLY in this
// function's environment (injected automatically by Supabase) — never in the frontend.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const SUPER_ADMIN_EMAIL = 'lukelabrador05@gmail.com';
const ASSIGNABLE_ROLES = ['administrator', 'staff'];
const ALLOWED_ORIGIN = Deno.env.get('ALLOWED_ORIGIN') ?? '*';

const cors = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

class HttpError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // 1) Authenticate the caller from their JWT.
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) throw new HttpError('Missing credentials', 401);
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) throw new HttpError('Invalid session', 401);
    const caller = userData.user;

    // 2) Verify the Super Admin role in the database (by user id).
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: me } = await admin
      .from('profiles')
      .select('id, email, full_name, role, is_active')
      .eq('id', caller.id)
      .maybeSingle();
    if (
      !me || me.role !== 'super_admin' || !me.is_active ||
      me.email.toLowerCase() !== SUPER_ADMIN_EMAIL || (caller.email ?? '').toLowerCase() !== SUPER_ADMIN_EMAIL
    ) {
      throw new HttpError('Only the Super Admin can manage accounts', 403);
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');

    const log = async (act: string, description: string) => {
      await admin.from('activity_logs').insert({
        user_id: me.id, user_name: me.full_name, action: act, description,
      });
    };

    const loadTarget = async (userId: unknown) => {
      if (typeof userId !== 'string' || !userId) throw new HttpError('userId is required');
      const { data: t } = await admin.from('profiles').select('id, email, full_name, role, is_active').eq('id', userId).maybeSingle();
      if (!t) throw new HttpError('User not found', 404);
      if (t.role === 'super_admin') throw new HttpError('The Super Admin account cannot be modified here', 403);
      return t;
    };

    switch (action) {
      case 'create': {
        const fullName = String(body.full_name ?? '').trim();
        const email = String(body.email ?? '').trim().toLowerCase();
        const password = String(body.password ?? '');
        const role = String(body.role ?? '');
        if (!fullName || fullName.length > 120) throw new HttpError('Full name is required (max 120 characters)');
        if (!EMAIL_RE.test(email)) throw new HttpError('A valid email address is required');
        if (email === SUPER_ADMIN_EMAIL) throw new HttpError('That email is reserved for the Super Admin');
        if (password.length < 8) throw new HttpError('Password must be at least 8 characters');
        if (!ASSIGNABLE_ROLES.includes(role)) throw new HttpError('Role must be Administrator or Staff');

        const { data: created, error: cErr } = await admin.auth.admin.createUser({
          email, password, email_confirm: true, user_metadata: { full_name: fullName },
        });
        if (cErr || !created?.user) throw new HttpError(cErr?.message ?? 'Could not create user');

        const { error: pErr } = await admin.from('profiles').insert({
          id: created.user.id, full_name: fullName, email, role, is_active: true,
        });
        if (pErr) {
          await admin.auth.admin.deleteUser(created.user.id); // roll back
          throw new HttpError(pErr.message);
        }
        await log('user_created', `Created ${role} account for ${fullName} <${email}>`);
        return json({ ok: true, id: created.user.id });
      }

      case 'update': {
        const t = await loadTarget(body.userId);
        const patch: Record<string, string> = {};
        if (body.full_name !== undefined) {
          const n = String(body.full_name).trim();
          if (!n || n.length > 120) throw new HttpError('Full name is required (max 120 characters)');
          patch.full_name = n;
        }
        if (body.role !== undefined) {
          if (!ASSIGNABLE_ROLES.includes(String(body.role))) throw new HttpError('Role must be Administrator or Staff');
          patch.role = String(body.role);
        }
        if (!Object.keys(patch).length) throw new HttpError('Nothing to update');
        const { error } = await admin.from('profiles').update(patch).eq('id', t.id);
        if (error) throw new HttpError(error.message);
        if (patch.role && patch.role !== t.role) {
          await log('role_changed', `Changed role of ${t.email} from ${t.role} to ${patch.role}`);
        }
        if (patch.full_name && patch.full_name !== t.full_name) {
          await log('user_updated', `Renamed ${t.email}: "${t.full_name}" -> "${patch.full_name}"`);
        }
        return json({ ok: true });
      }

      case 'set_active': {
        const t = await loadTarget(body.userId);
        const active = Boolean(body.active);
        const { error: bErr } = await admin.auth.admin.updateUserById(t.id, { ban_duration: active ? 'none' : '876000h' });
        if (bErr) throw new HttpError(bErr.message);
        const { error } = await admin.from('profiles').update({ is_active: active }).eq('id', t.id);
        if (error) throw new HttpError(error.message);
        await log(active ? 'account_reactivated' : 'account_disabled', `${active ? 'Reactivated' : 'Disabled'} account ${t.email}`);
        return json({ ok: true });
      }

      case 'reset_password': {
        const t = await loadTarget(body.userId);
        const password = String(body.password ?? '');
        if (password.length < 8) throw new HttpError('Password must be at least 8 characters');
        const { error } = await admin.auth.admin.updateUserById(t.id, { password });
        if (error) throw new HttpError(error.message);
        await log('password_reset', `Reset password for ${t.email}`);
        return json({ ok: true });
      }

      case 'delete': {
        const t = await loadTarget(body.userId);
        if (t.id === me.id) throw new HttpError('You cannot delete your own account');
        await log('user_deleted', `Deleted account ${t.full_name} <${t.email}>`);
        const { error } = await admin.auth.admin.deleteUser(t.id);
        if (error) throw new HttpError(error.message);
        return json({ ok: true });
      }

      default:
        throw new HttpError('Unknown action');
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Internal error' }, 500);
  }
});
