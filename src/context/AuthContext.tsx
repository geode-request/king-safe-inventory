import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';

export type Portal = 'user' | 'admin';

interface Perms {
  canEditProducts: boolean; // add / edit / delete / import
  canViewReports: boolean;
  canManageUsers: boolean;
}

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  perms: Perms;
  signIn: (email: string, password: string, portal: Portal) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, role, is_active, created_at')
    .eq('id', userId)
    .maybeSingle();
  if (error || !data) return null;
  return data as Profile;
}

function authMessage(msg: string): string {
  if (/invalid login credentials/i.test(msg)) return 'Incorrect email or password.';
  if (/email not confirmed/i.test(msg)) return 'This account has not been confirmed yet.';
  if (/banned|disabled/i.test(msg)) return 'This account has been disabled. Contact the Super Admin.';
  if (/rate limit|too many/i.test(msg)) return 'Too many attempts. Please wait a moment and try again.';
  if (/Failed to fetch|network/i.test(msg)) return 'Network error — check your connection.';
  return msg;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const applyProfile = useCallback(async (userId: string) => {
    const p = await fetchProfile(userId);
    if (!p || !p.is_active) {
      // No profile row (e.g. someone signed up publicly) or a disabled account: no access.
      setProfile(null);
      await supabase.auth.signOut();
      return null;
    }
    setProfile(p);
    return p;
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      if (data.session) await applyProfile(data.session.user.id);
      if (alive) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (!s) setProfile(null);
      else if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        // defer: never await Supabase calls inside this callback
        setTimeout(() => { void applyProfile(s.user.id); }, 0);
      }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [applyProfile]);

  const signIn = useCallback(async (email: string, password: string, portal: Portal) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error || !data.user) throw new Error(authMessage(error?.message ?? 'Sign in failed'));
    const p = await fetchProfile(data.user.id);
    if (!p || !p.is_active) {
      await supabase.auth.signOut();
      throw new Error('Your account is not authorised for this system or has been disabled.');
    }
    if (portal === 'admin' && p.role === 'staff') {
      await supabase.auth.signOut();
      throw new Error('The admin portal is for administrators only. Please use the regular login.');
    }
    setProfile(p);
    await supabase.rpc('log_activity', { p_action: 'login', p_description: `Signed in via ${portal === 'admin' ? 'admin' : 'regular'} login` });
  }, []);

  const signOut = useCallback(async () => {
    try { await supabase.rpc('log_activity', { p_action: 'logout', p_description: 'Signed out' }); } catch { /* best effort */ }
    await supabase.auth.signOut();
    setProfile(null);
  }, []);

  const perms = useMemo<Perms>(() => {
    const r = profile?.role;
    return {
      canEditProducts: r === 'super_admin' || r === 'administrator',
      canViewReports: r === 'super_admin' || r === 'administrator',
      canManageUsers: r === 'super_admin',
    };
  }, [profile]);

  const value = useMemo(() => ({ session, profile, loading, perms, signIn, signOut }), [session, profile, loading, perms, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
