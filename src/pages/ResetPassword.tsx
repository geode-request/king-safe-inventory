import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

export default function ResetPassword() {
  const nav = useNavigate();
  const [ready, setReady] = useState(false);
  const [expired, setExpired] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') setReady(true);
    });
    supabase.auth.getSession().then(({ data }) => { if (data.session) setReady(true); });
    const t = setTimeout(() => setExpired(true), 4000);
    return () => { sub.subscription.unsubscribe(); clearTimeout(t); };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (pw.length < 8) return setError('Password must be at least 8 characters.');
    if (pw !== pw2) return setError('Passwords do not match.');
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password: pw });
    if (err) { setError(err.message); setBusy(false); return; }
    setDone(true);
    await supabase.auth.signOut();
    setTimeout(() => nav('/login'), 1800);
  };

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <div className="card w-full max-w-md space-y-4 p-7">
        <h1 className="font-display text-xl font-semibold text-gold">Choose a new password</h1>
        {done ? (
          <p className="text-sm text-ok">Password updated. Redirecting to sign in…</p>
        ) : !ready ? (
          expired ? (
            <p className="text-sm text-muted">This reset link is invalid or has expired. <Link className="text-gold underline" to="/login">Request a new one</Link>.</p>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin text-gold" /> Verifying link…</p>
          )
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div><label className="label">New password</label><input type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></div>
            <div><label className="label">Confirm password</label><input type="password" className="input" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></div>
            {error && <p role="alert" className="text-sm text-bad">{error}</p>}
            <button className="btn-gold w-full" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Update password</button>
          </form>
        )}
      </div>
    </div>
  );
}
