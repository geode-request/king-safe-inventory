import { useState, type FormEvent, type ReactNode } from 'react';
import { Loader2, LogOut, MonitorSmartphone } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePrefs, type Density } from '../context/PrefsContext';
import { useToast } from '../context/ToastContext';
import { supabase, friendlyError } from '../lib/supabase';
import { ROLE_LABEL } from '../lib/types';
import { fmtDate } from '../lib/format';
import { PageTitle } from '../components/ui';

function Section({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <section className="card p-6">
      <h2 className="panel-title">{title}</h2>
      {desc && <p className="mt-1 text-sm text-muted">{desc}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

const Row = ({ k, v }: { k: string; v: ReactNode }) => (
  <div className="flex justify-between gap-4 border-b border-line/60 py-2.5 text-sm last:border-0"><span className="text-muted">{k}</span><span className="text-right">{v}</span></div>
);

export default function Settings() {
  const { profile, signOut } = useAuth();
  const { prefs, setPrefs } = usePrefs();
  const { toast } = useToast();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!cur) return setErr('Enter your current password.');
    if (pw.length < 8) return setErr('New password must be at least 8 characters.');
    if (pw !== pw2) return setErr('New passwords do not match.');
    if (pw === cur) return setErr('New password must be different from the current one.');
    setBusy(true);
    // Re-verify the current password before allowing a change.
    const { error: vErr } = await supabase.auth.signInWithPassword({ email: profile!.email, password: cur });
    if (vErr) { setBusy(false); return setErr('Current password is incorrect.'); }
    const { error: uErr } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (uErr) return setErr(friendlyError(uErr));
    await supabase.rpc('log_activity', { p_action: 'password_changed', p_description: 'Changed own password' });
    setCur(''); setPw(''); setPw2('');
    toast('success', 'Password updated.');
  };

  const otherSessions = async () => {
    const { error } = await supabase.auth.signOut({ scope: 'others' });
    if (error) toast('error', friendlyError(error)); else toast('success', 'Signed out of all other devices.');
  };

  const pref = (patch: Parameters<typeof setPrefs>[0]) => {
    setPrefs(patch);
    void supabase.rpc('log_activity', { p_action: 'settings_changed', p_description: `Changed preference: ${Object.keys(patch).join(', ')}` });
    toast('success', 'Preference saved.');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageTitle title="Settings" subtitle="Your account and personal preferences." />

      <Section title="Account Information">
        <Row k="Full name" v={profile?.full_name} />
        <Row k="Email" v={profile?.email} />
        <Row k="Role" v={<span className="text-gold-light">{profile ? ROLE_LABEL[profile.role] : ''}</span>} />
        <Row k="Member since" v={fmtDate(profile?.created_at)} />
        <p className="mt-3 text-xs text-muted">Name and role are managed by the Super Admin.</p>
      </Section>

      <Section title="Change Password">
        <form onSubmit={changePassword} className="space-y-4" noValidate>
          <div><label className="label">Current password</label><input type="password" className="input" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label">New password</label><input type="password" className="input" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
            <div><label className="label">Confirm new password</label><input type="password" className="input" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
          </div>
          {err && <p role="alert" className="text-sm text-bad">{err}</p>}
          <button className="btn-gold" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Update password</button>
        </form>
      </Section>

      <Section title="Display Preferences" desc="Saved in this browser.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Currency symbol</label>
            <select className="input" value={prefs.currency} onChange={(e) => pref({ currency: e.target.value })}>
              {['₱', '$', '€', '£', '¥', '₹', 'A$', 'S$'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="flex items-end">
            <Toggle checked={prefs.reduceMotion} onChange={(v) => pref({ reduceMotion: v })} label="Reduce motion and animations" />
          </div>
        </div>
      </Section>

      <Section title="Spreadsheet Preferences" desc="Applies to the Inventory Register on this device.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Row density</label>
            <select className="input" value={prefs.density} onChange={(e) => pref({ density: e.target.value as Density })}>
              <option value="compact">Compact (28 px)</option>
              <option value="comfortable">Comfortable (36 px)</option>
              <option value="spacious">Spacious (44 px)</option>
            </select>
          </div>
          <div>
            <label className="label">Default page size</label>
            <select className="input" value={prefs.pageSize} onChange={(e) => pref({ pageSize: Number(e.target.value) })}>
              {[25, 50, 100, 200, 500].map((n) => <option key={n} value={n}>{n} rows</option>)}
            </select>
          </div>
          <div className="sm:col-span-2"><Toggle checked={prefs.stripes} onChange={(v) => pref({ stripes: v })} label="Alternating row backgrounds" /></div>
        </div>
      </Section>

      <Section title="Session Management">
        <div className="flex items-start gap-3 text-sm text-muted">
          <MonitorSmartphone className="mt-0.5 h-5 w-5 text-gold" />
          <p>You stay signed in on this device until you log out. If you used a shared computer, sign out everywhere else.</p>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn" onClick={() => void otherSessions()}>Sign out other devices</button>
          <button className="btn-danger" onClick={() => void signOut()}><LogOut className="h-4 w-4" />Log out of this device</button>
        </div>
      </Section>
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex items-center gap-3 text-sm">
      <span className={`relative h-6 w-11 rounded-full border transition-colors ${checked ? 'border-gold bg-gold/30' : 'border-line bg-panel'}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${checked ? 'left-6 bg-gold' : 'left-1 bg-muted'}`} />
      </span>
      {label}
    </button>
  );
}
