import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { KeyRound, Loader2, Pencil, Power, ScrollText, Trash2, UserPlus, Users } from 'lucide-react';
import { supabase, friendlyError } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useActivity } from '../hooks/useTransactions';
import { ROLE_LABEL, type Profile, type Role } from '../lib/types';
import { fmtDate, fmtDateTime } from '../lib/format';
import { ConfirmDialog, EmptyState, ErrorBanner, Field, Modal, PageTitle, Spinner } from '../components/ui';

type Assignable = Exclude<Role, 'super_admin'>;

async function adminCall(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body });
  if (error) {
    // supabase-js hides the JSON error body inside the response context
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try { const j = await ctx.json(); if (j?.error) throw new Error(j.error); } catch (e) { if (e instanceof Error && e.message !== 'Unexpected end of JSON input') throw e; }
    }
    throw new Error(friendlyError(error));
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

const ROLE_STYLE: Record<Role, string> = {
  super_admin: 'border-gold bg-gold/15 text-gold-light',
  administrator: 'border-ok/40 bg-ok/10 text-ok',
  staff: 'border-line bg-panel text-muted',
};

export default function UserManagement() {
  const { profile: me } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<'accounts' | 'logs'>('accounts');
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<null | 'create' | { kind: 'edit' | 'password' | 'delete' | 'toggle'; user: Profile }>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const { data, error: e } = await supabase.from('profiles').select('*').order('created_at', { ascending: true });
    if (e) setError(friendlyError(e)); else setUsers(data as Profile[]);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const done = async (msg: string) => { setModal(null); toast('success', msg); await load(); };

  return (
    <div>
      <PageTitle
        title="User Management" subtitle="Only the Super Admin can create and manage accounts."
        actions={tab === 'accounts' ? <button className="btn-gold" onClick={() => setModal('create')}><UserPlus className="h-4 w-4" />Create User</button> : undefined}
      />
      <div className="mb-4 flex gap-2">
        {([['accounts', 'Accounts', Users], ['logs', 'Activity Log', ScrollText]] as const).map(([k, label, Icon]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm transition-colors ${tab === k ? 'border-gold bg-gold/10 font-semibold text-gold-light' : 'border-line bg-card hover:border-gold/50'}`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      {tab === 'accounts' ? (
        <>
          {error && <ErrorBanner text={error} onRetry={() => void load()} />}
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px]">
                <thead className="border-b border-line bg-panel">
                  <tr><th className="th">Name</th><th className="th">Email</th><th className="th">Role</th><th className="th">Status</th><th className="th">Created</th><th className="th text-right">Actions</th></tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const isSuper = u.role === 'super_admin';
                    return (
                      <tr key={u.id} className="border-b border-line/60 hover:bg-panel">
                        <td className="td font-medium">{u.full_name}{u.id === me?.id && <span className="ml-2 text-xs text-muted">(you)</span>}</td>
                        <td className="td text-muted">{u.email}</td>
                        <td className="td"><span className={`rounded-full border px-2.5 py-0.5 text-xs ${ROLE_STYLE[u.role]}`}>{ROLE_LABEL[u.role]}</span></td>
                        <td className="td">{u.is_active ? <span className="text-ok">Active</span> : <span className="text-bad">Disabled</span>}</td>
                        <td className="td text-muted">{fmtDate(u.created_at)}</td>
                        <td className="td">
                          {isSuper ? <span className="block text-right text-xs text-muted">Protected</span> : (
                            <div className="flex justify-end gap-1">
                              <IconBtn label="Edit user" icon={Pencil} onClick={() => setModal({ kind: 'edit', user: u })} />
                              <IconBtn label="Reset password" icon={KeyRound} onClick={() => setModal({ kind: 'password', user: u })} />
                              <IconBtn label={u.is_active ? 'Disable account' : 'Reactivate account'} icon={Power} onClick={() => setModal({ kind: 'toggle', user: u })} />
                              <IconBtn label="Delete account" icon={Trash2} danger onClick={() => setModal({ kind: 'delete', user: u })} />
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {loading && <div className="p-8"><Spinner label="Loading accounts…" /></div>}
            {!loading && users.length === 0 && <EmptyState icon={Users} title="No accounts" />}
          </div>
        </>
      ) : <ActivityTab />}

      {modal === 'create' && <CreateUser onClose={() => setModal(null)} onDone={() => done('Account created.')} />}
      {modal && typeof modal === 'object' && modal.kind === 'edit' && <EditUser user={modal.user} onClose={() => setModal(null)} onDone={() => done('Account updated.')} />}
      {modal && typeof modal === 'object' && modal.kind === 'password' && <ResetPw user={modal.user} onClose={() => setModal(null)} onDone={() => done('Password reset.')} />}
      {modal && typeof modal === 'object' && modal.kind === 'toggle' && (
        <Action
          user={modal.user} danger={modal.user.is_active} confirmLabel={modal.user.is_active ? 'Disable' : 'Reactivate'}
          title={modal.user.is_active ? 'Disable account?' : 'Reactivate account?'}
          text={modal.user.is_active ? `${modal.user.full_name} will be signed out and unable to log in until reactivated.` : `${modal.user.full_name} will be able to log in again.`}
          run={() => adminCall({ action: 'set_active', userId: modal.user.id, active: !modal.user.is_active })}
          onClose={() => setModal(null)} onDone={() => done(modal.user.is_active ? 'Account disabled.' : 'Account reactivated.')}
        />
      )}
      {modal && typeof modal === 'object' && modal.kind === 'delete' && (
        <Action
          user={modal.user} danger confirmLabel="Delete account" title="Delete account permanently?"
          text={`${modal.user.full_name} (${modal.user.email}) will be removed. Their past transactions stay in Stock History. This cannot be undone.`}
          run={() => adminCall({ action: 'delete', userId: modal.user.id })}
          onClose={() => setModal(null)} onDone={() => done('Account deleted.')}
        />
      )}
    </div>
  );
}

function IconBtn({ icon: Icon, label, onClick, danger }: { icon: typeof Pencil; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button title={label} aria-label={label} onClick={onClick}
      className={`rounded-md border border-transparent p-2 text-muted transition-colors hover:border-line hover:bg-card ${danger ? 'hover:text-bad' : 'hover:text-gold'}`}>
      <Icon className="h-4 w-4" />
    </button>
  );
}

function Action({ user, title, text, confirmLabel, danger, run, onClose, onDone }: {
  user: Profile; title: string; text: string; confirmLabel: string; danger?: boolean;
  run: () => Promise<unknown>; onClose: () => void; onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  void user;
  return (
    <ConfirmDialog
      title={title} danger={danger} busy={busy} confirmLabel={confirmLabel} onCancel={onClose}
      message={<><p>{text}</p>{err && <p className="mt-3 text-bad">{err}</p>}</>}
      onConfirm={async () => {
        setBusy(true); setErr('');
        try { await run(); onDone(); } catch (e) { setErr((e as Error).message); setBusy(false); }
      }}
    />
  );
}

function CreateUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ full_name: '', email: '', password: '', confirm: '', role: 'staff' as Assignable });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.full_name.trim()) return setErr('Full name is required.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setErr('Enter a valid email address.');
    if (f.password.length < 8) return setErr('Password must be at least 8 characters.');
    if (f.password !== f.confirm) return setErr('Passwords do not match.');
    setBusy(true); setErr('');
    try {
      await adminCall({ action: 'create', full_name: f.full_name.trim(), email: f.email.trim(), password: f.password, role: f.role });
      onDone();
    } catch (e2) { setErr((e2 as Error).message); setBusy(false); }
  };

  return (
    <Modal title="Create User" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn-gold" form="create-user" type="submit" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Create Account</button>
    </>}>
      <form id="create-user" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Full Name"><input className="input" autoFocus value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="Email Address"><input className="input" type="email" autoComplete="off" value={f.email} onChange={set('email')} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Password"><input className="input" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} /></Field>
          <Field label="Confirm Password"><input className="input" type="password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} /></Field>
        </div>
        <Field label="Account Role" hint="Super Admin is reserved and cannot be assigned.">
          <select className="input" value={f.role} onChange={set('role')}>
            <option value="administrator">Administrator — manage inventory, stock, reports</option>
            <option value="staff">Staff — view inventory, Stock In / Out, history</option>
          </select>
        </Field>
        {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      </form>
    </Modal>
  );
}

function EditUser({ user, onClose, onDone }: { user: Profile; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(user.full_name);
  const [role, setRole] = useState<Assignable>(user.role as Assignable);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const changed = name.trim() !== user.full_name || role !== user.role;
  return (
    <Modal title="Edit User" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn-gold" disabled={busy || !changed || !name.trim()} onClick={async () => {
        setBusy(true); setErr('');
        try { await adminCall({ action: 'update', userId: user.id, full_name: name.trim(), role }); onDone(); }
        catch (e) { setErr((e as Error).message); setBusy(false); }
      }}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save Changes</button>
    </>}>
      <div className="space-y-4">
        <Field label="Email"><input className="input" value={user.email} disabled /></Field>
        <Field label="Full Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Account Role">
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as Assignable)}>
            <option value="administrator">Administrator</option>
            <option value="staff">Staff</option>
          </select>
        </Field>
        {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      </div>
    </Modal>
  );
}

function ResetPw({ user, onClose, onDone }: { user: Profile; onClose: () => void; onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Modal title={`Reset password — ${user.full_name}`} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn-gold" disabled={busy} onClick={async () => {
        if (pw.length < 8) return setErr('Password must be at least 8 characters.');
        if (pw !== pw2) return setErr('Passwords do not match.');
        setBusy(true); setErr('');
        try { await adminCall({ action: 'reset_password', userId: user.id, password: pw }); onDone(); }
        catch (e) { setErr((e as Error).message); setBusy(false); }
      }}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Reset Password</button>
    </>}>
      <div className="space-y-4">
        <Field label="New Password"><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field label="Confirm Password"><input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
        {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      </div>
    </Modal>
  );
}

function ActivityTab() {
  const { logs, loading, error, reload } = useActivity(300);
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? logs.filter((l) => `${l.user_name} ${l.action} ${l.description}`.toLowerCase().includes(t)) : logs;
  }, [logs, q]);
  return (
    <>
      {error && <ErrorBanner text={error} onRetry={() => void reload()} />}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line p-4">
          <input className="input max-w-xs" placeholder="Filter activity…" value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="text-xs text-muted">Read-only · latest 300 entries · cannot be edited or deleted</span>
        </div>
        <div className="max-h-[65vh] overflow-auto">
          <table className="w-full min-w-[760px]">
            <thead className="sticky top-0 border-b border-line bg-panel"><tr><th className="th">When</th><th className="th">User</th><th className="th">Action</th><th className="th">Description</th></tr></thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id} className="border-b border-line/60 hover:bg-panel">
                  <td className="td whitespace-nowrap text-muted">{fmtDateTime(l.created_at)}</td>
                  <td className="td">{l.user_name ?? 'System'}</td>
                  <td className="td"><span className="rounded border border-line px-2 py-0.5 font-mono text-xs text-gold-light">{l.action}</span></td>
                  <td className="td text-[#d0d0d0]">{l.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {loading && <div className="p-8"><Spinner label="Loading activity…" /></div>}
        {!loading && rows.length === 0 && <EmptyState icon={ScrollText} title="No activity" />}
      </div>
    </>
  );
}
