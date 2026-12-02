import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Package, CornerDownLeft } from 'lucide-react';
import { useProducts } from '../../context/ProductsContext';
import { useAuth } from '../../context/AuthContext';

export default function SearchPalette({ onClose }: { onClose: () => void }) {
  const { products } = useProducts();
  const { perms } = useAuth();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);

  const results = useMemo(() => {
    const pages = [
      { label: 'Dashboard', to: '/' }, { label: 'Inventory', to: '/inventory' },
      { label: 'Stock In', to: '/stock-in' }, { label: 'Stock Out', to: '/stock-out' },
      { label: 'Stock History', to: '/history' },
      ...(perms.canViewReports ? [{ label: 'Reports', to: '/reports' }] : []),
      ...(perms.canManageUsers ? [{ label: 'User Management', to: '/users' }] : []),
      { label: 'Settings', to: '/settings' },
    ];
    const t = q.trim().toLowerCase();
    const pg = pages.filter((p) => !t || p.label.toLowerCase().includes(t)).map((p) => ({ kind: 'page' as const, ...p }));
    const pr = t
      ? products.filter((p) => p.product_name.toLowerCase().includes(t)).slice(0, 8)
          .map((p) => ({ kind: 'product' as const, label: p.product_name, to: `/inventory?q=${encodeURIComponent(p.product_name)}` }))
      : [];
    return [...pr, ...pg];
  }, [q, products, perms]);

  const go = (i: number) => { const r = results[i]; if (r) { onClose(); nav(r.to); } };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-[12vh] backdrop-blur-sm" onMouseDown={onClose}>
      <div className="animate-pop w-full max-w-xl overflow-hidden rounded-xl border border-line bg-panel shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-4 w-4 text-gold" />
          <input
            ref={ref} value={q} onChange={(e) => { setQ(e.target.value); setIdx(0); }}
            placeholder="Search products and pages…"
            className="h-12 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-[#666]"
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, results.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
              else if (e.key === 'Enter') go(idx);
            }}
          />
        </div>
        <div className="max-h-80 overflow-y-auto py-1">
          {results.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted">No results.</p>}
          {results.map((r, i) => (
            <button
              key={`${r.kind}-${r.to}`} onClick={() => go(i)} onMouseEnter={() => setIdx(i)}
              className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm ${i === idx ? 'bg-gold/10 text-gold-light' : 'text-white'}`}
            >
              {r.kind === 'product' ? <Package className="h-4 w-4 text-gold" /> : <CornerDownLeft className="h-4 w-4 text-muted" />}
              <span className="flex-1 truncate">{r.label}</span>
              <span className="text-[10px] uppercase tracking-wider text-muted">{r.kind}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
