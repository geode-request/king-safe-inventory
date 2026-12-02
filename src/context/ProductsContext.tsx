import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase, friendlyError } from '../lib/supabase';
import type { Product, ProductInput } from '../lib/types';
import { useAuth } from './AuthContext';

interface Ctx {
  products: Product[];
  loading: boolean;
  error: string | null;
  lastSync: Date | null;
  refresh: () => Promise<void>;
  addProduct: (input: ProductInput) => Promise<Product>;
  updateProduct: (id: string, patch: Partial<ProductInput>) => Promise<Product>;
  deleteProducts: (ids: string[]) => Promise<void>;
}

const ProductsCtx = createContext<Ctx | null>(null);
const PAGE = 1000;

export function ProductsProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const all: Product[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error: e } = await supabase
          .from('products').select('*').order('product_name', { ascending: true }).range(from, from + PAGE - 1);
        if (e) throw e;
        all.push(...(data as Product[]));
        if (!data || data.length < PAGE) break;
      }
      setProducts(all);
      setLastSync(new Date());
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (profile) void refresh(); }, [profile, refresh]);

  // Live sync: changes made on any device (website, phone app) arrive here via Supabase Realtime.
  // Also re-sync when the app/tab returns to the foreground.
  useEffect(() => {
    if (!profile) return;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { void refresh(); }, 600);
    };
    const channel = supabase
      .channel('products-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, schedule)
      .subscribe();
    const onVisible = () => { if (document.visibilityState === 'visible') schedule(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.removeChannel(channel);
    };
  }, [profile, refresh]);

  const addProduct = useCallback(async (input: ProductInput) => {
    const { data, error: e } = await supabase.from('products').insert(input).select().single();
    if (e) throw new Error(friendlyError(e));
    const p = data as Product;
    setProducts((s) => [...s, p].sort((a, b) => a.product_name.localeCompare(b.product_name)));
    setLastSync(new Date());
    return p;
  }, []);

  const updateProduct = useCallback(async (id: string, patch: Partial<ProductInput>) => {
    const { data, error: e } = await supabase.from('products').update(patch).eq('id', id).select().maybeSingle();
    if (e) throw new Error(friendlyError(e));
    if (!data) throw new Error('Update was not saved — the product no longer exists or you lack permission.');
    const p = data as Product;
    setProducts((s) => s.map((x) => (x.id === id ? p : x)));
    setLastSync(new Date());
    return p;
  }, []);

  const deleteProducts = useCallback(async (ids: string[]) => {
    const { error: e } = await supabase.from('products').delete().in('id', ids);
    if (e) throw new Error(friendlyError(e));
    const set = new Set(ids);
    setProducts((s) => s.filter((x) => !set.has(x.id)));
    setLastSync(new Date());
  }, []);

  const value = useMemo(
    () => ({ products, loading, error, lastSync, refresh, addProduct, updateProduct, deleteProducts }),
    [products, loading, error, lastSync, refresh, addProduct, updateProduct, deleteProducts],
  );
  return <ProductsCtx.Provider value={value}>{children}</ProductsCtx.Provider>;
}

export function useProducts() {
  const c = useContext(ProductsCtx);
  if (!c) throw new Error('useProducts outside provider');
  return c;
}
