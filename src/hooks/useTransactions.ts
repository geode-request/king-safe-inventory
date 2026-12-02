import { useCallback, useEffect, useState } from 'react';
import { supabase, friendlyError } from '../lib/supabase';
import type { ActivityLog, StockTx, TxType } from '../lib/types';

interface Opts { from?: string; to?: string; type?: TxType | 'all'; max?: number }

/** Loads stock transactions (newest first), optionally filtered by transaction date and type. */
export function useTransactions({ from, to, type = 'all', max = 5000 }: Opts = {}) {
  const [tx, setTx] = useState<StockTx[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const all: StockTx[] = [];
      for (let start = 0; start < max; start += 1000) {
        let q = supabase.from('stock_transactions').select('*').order('created_at', { ascending: false }).range(start, start + 999);
        if (from) q = q.gte('transaction_date', from);
        if (to) q = q.lte('transaction_date', to);
        if (type !== 'all') q = q.eq('transaction_type', type);
        const { data, error: e } = await q;
        if (e) throw e;
        all.push(...(data as StockTx[]));
        if (!data || data.length < 1000) break;
      }
      setTx(all);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [from, to, type, max]);

  useEffect(() => { void load(); }, [load]);
  return { tx, loading, error, reload: load };
}

export function useActivity(limit = 100) {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    const { data, error: e } = await supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(limit);
    if (e) setError(friendlyError(e)); else setLogs((data ?? []) as ActivityLog[]);
    setLoading(false);
  }, [limit]);

  useEffect(() => { void load(); }, [load]);
  return { logs, loading, error, reload: load };
}
