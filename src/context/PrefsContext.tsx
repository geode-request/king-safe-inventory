import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fmtMoney, fmtCompactMoney } from '../lib/format';

export type Density = 'compact' | 'comfortable' | 'spacious';

export interface Prefs {
  currency: string;
  density: Density;
  pageSize: number;
  stripes: boolean;
  reduceMotion: boolean;
}

const DEFAULTS: Prefs = { currency: '₱', density: 'comfortable', pageSize: 50, stripes: true, reduceMotion: false };
const KEY = 'kingsafe.prefs.v1';

interface Ctx {
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  money: (n: number) => string;
  moneyCompact: (n: number) => string;
}

const PrefsCtx = createContext<Ctx | null>(null);

function load(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch { /* storage unavailable */ }
  return DEFAULTS;
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setState] = useState<Prefs>(load);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
    document.documentElement.classList.toggle('reduce-motion', prefs.reduceMotion);
  }, [prefs]);

  const value = useMemo<Ctx>(() => ({
    prefs,
    setPrefs: (p) => setState((s) => ({ ...s, ...p })),
    money: (n) => fmtMoney(n, prefs.currency),
    moneyCompact: (n) => fmtCompactMoney(n, prefs.currency),
  }), [prefs]);

  return <PrefsCtx.Provider value={value}>{children}</PrefsCtx.Provider>;
}

export function usePrefs() {
  const c = useContext(PrefsCtx);
  if (!c) throw new Error('usePrefs outside provider');
  return c;
}
