import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isConfigured = Boolean(url && anon);

// Only the public anon key is ever used in the browser. Security is enforced by
// Row Level Security and SECURITY DEFINER functions in the database.
export const supabase = createClient(url || 'http://localhost:54321', anon || 'missing-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Convert Supabase / Postgres errors into messages a person can act on. */
export function friendlyError(e: unknown): string {
  const err = e as { code?: string; message?: string; details?: string } | null;
  if (!err) return 'Something went wrong.';
  const msg = err.message ?? 'Something went wrong.';
  if (err.code === '23505') return 'A product with this name already exists.';
  if (err.code === '23514') return 'One of the values is not allowed (quantities and prices cannot be negative).';
  if (err.code === '42501' || /row-level security|permission denied/i.test(msg)) {
    return 'You do not have permission to do that.';
  }
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Network error — check your connection and try again.';
  return msg;
}

/** Base path used for building absolute redirect URLs (GitHub Pages sub-path aware). */
export const appBase = () => {
  // The Android app runs from https://localhost, so password-reset emails must point at the website.
  const pub = import.meta.env.VITE_PUBLIC_URL as string | undefined;
  if (pub) return `${pub.replace(/\/+$/, '')}/`;
  return `${window.location.origin}${import.meta.env.BASE_URL}`.replace(/\/+$/, '/');
};
