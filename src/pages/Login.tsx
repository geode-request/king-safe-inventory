import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth, type Portal } from '../context/AuthContext';
import { appBase, supabase } from '../lib/supabase';

export default function Login({ portal }: { portal: Portal }) {
  const { signIn, session, profile, loading } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [forgot, setForgot] = useState(false);

  if (!loading && session && profile) return <Navigate to={from} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(''); setInfo(''); setBusy(true);
    try {
      if (forgot) {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
          redirectTo: `${appBase()}reset-password`,
        });
        if (err) throw new Error(err.message);
        // Same message whether or not the account exists (no account enumeration).
        setInfo('If an account exists for that email, a password reset link has been sent.');
      } else {
        await signIn(email, password, portal);
        nav(from, { replace: true });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const isAdmin = portal === 'admin';

  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(212,175,55,0.08),transparent_60%)]" />
      <div className="relative w-full max-w-md animate-fade-in">
        <div className="mb-6 text-center">
          <div className="mx-auto w-56 overflow-hidden rounded-xl border border-gold/30 bg-black">
            <img src={`${import.meta.env.BASE_URL}logo.png`} alt="King Safe" className="mx-auto h-28 w-auto object-contain" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-semibold tracking-[0.25em] text-gold">KING SAFE</h1>
          <p className="mt-1 text-[11px] uppercase tracking-[0.25em] text-muted">Inventory Management</p>
        </div>

        <form onSubmit={submit} className="card space-y-4 p-7">
          <div className="flex items-center gap-2">
            {isAdmin && <ShieldCheck className="h-5 w-5 text-gold" />}
            <h2 className="font-display text-xl font-semibold">
              {forgot ? 'Reset password' : isAdmin ? 'Administrator sign in' : 'Sign in'}
            </h2>
          </div>

          <div>
            <label className="label" htmlFor="email">Email</label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
              <input id="email" type="email" required autoComplete="email" className="input pl-9" value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
            </div>
          </div>

          {!forgot && (
            <div>
              <label className="label" htmlFor="password">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
                <input id="password" type="password" required autoComplete="current-password" className="input pl-9"
                  value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
              </div>
            </div>
          )}

          {error && <div role="alert" className="rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">{error}</div>}
          {info && <div className="rounded-lg border border-ok/40 bg-ok/10 px-3 py-2 text-sm text-ok">{info}</div>}

          <button type="submit" className="btn-gold w-full" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {forgot ? 'Send reset link' : 'Login'}
          </button>

          <div className="flex items-center justify-between text-xs">
            <button type="button" className="text-muted hover:text-gold" onClick={() => { setForgot((v) => !v); setError(''); setInfo(''); }}>
              {forgot ? 'Back to sign in' : 'Forgot password?'}
            </button>
            <Link className="text-muted hover:text-gold" to={isAdmin ? '/login' : '/admin-login'}>
              {isAdmin ? 'Regular login' : 'Admin login'}
            </Link>
          </div>
        </form>
        <p className="mt-5 text-center text-xs text-muted">Accounts are created by the Super Admin only.</p>
      </div>
    </div>
  );
}
