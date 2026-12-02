import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, ChevronRight, LogOut, Menu, Search, Settings as Cog, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useProducts } from '../../context/ProductsContext';
import { ROLE_LABEL, stockStatus } from '../../lib/types';
import SearchPalette from './SearchPalette';

const TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/inventory': 'Inventory',
  '/stock-in': 'Stock In',
  '/stock-out': 'Stock Out',
  '/history': 'Stock History',
  '/reports': 'Reports',
  '/users': 'User Management',
  '/settings': 'Settings',
};

function useClickOutside(ref: React.RefObject<HTMLElement>, cb: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) cb(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [ref, cb]);
}

export default function Topbar({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation();
  const nav = useNavigate();
  const { profile, signOut } = useAuth();
  const { products } = useProducts();
  const [search, setSearch] = useState(false);
  const [bell, setBell] = useState(false);
  const [menu, setMenu] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useClickOutside(bellRef, () => setBell(false));
  useClickOutside(menuRef, () => setMenu(false));

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(true); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const title = TITLES[pathname] ?? 'King Safe';
  const alerts = useMemo(
    () => products.map((p) => ({ p, s: stockStatus(p) })).filter((x) => x.s !== 'normal')
      .sort((a, b) => (a.s === b.s ? a.p.quantity - b.p.quantity : a.s === 'out' ? -1 : 1)),
    [products],
  );

  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line bg-panel px-4 sm:px-6">
      <button className="rounded-md p-2 text-muted hover:text-white lg:hidden" onClick={onMenu} aria-label="Open menu">
        <Menu className="h-5 w-5" />
      </button>

      <div className="min-w-0 flex-1">
        <h2 className="truncate font-display text-lg font-semibold leading-tight text-white">{title}</h2>
        <nav className="hidden items-center gap-1 text-xs text-muted sm:flex" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-gold">King Safe</Link>
          {pathname !== '/' && (<><ChevronRight className="h-3 w-3" /><span className="text-gold/90">{title}</span></>)}
        </nav>
      </div>

      <button
        onClick={() => setSearch(true)}
        className="hidden items-center gap-2 rounded-lg border border-line bg-card px-3 py-2 text-sm text-muted transition-colors hover:border-gold/50 hover:text-white md:flex md:w-64"
      >
        <Search className="h-4 w-4" />
        <span className="flex-1 text-left">Search…</span>
        <kbd className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px]">Ctrl K</kbd>
      </button>
      <button className="rounded-md p-2 text-muted hover:text-white md:hidden" onClick={() => setSearch(true)} aria-label="Search">
        <Search className="h-5 w-5" />
      </button>

      <div className="relative" ref={bellRef}>
        <button
          onClick={() => setBell((v) => !v)} aria-label="Notifications"
          className="relative rounded-lg border border-line bg-card p-2 text-muted transition-colors hover:border-gold/50 hover:text-gold"
        >
          <Bell className="h-[18px] w-[18px]" />
          {alerts.length > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-bad px-1 text-[10px] font-bold text-white">
              {alerts.length > 99 ? '99+' : alerts.length}
            </span>
          )}
        </button>
        {bell && (
          <div className="absolute right-0 top-12 z-30 w-80 rounded-xl border border-line bg-panel shadow-2xl animate-pop">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <span className="font-display font-semibold">Stock Alerts</span>
              <span className="text-xs text-muted">{alerts.length} item{alerts.length === 1 ? '' : 's'}</span>
            </div>
            <div className="max-h-80 overflow-y-auto">
              {alerts.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted">All products are at healthy stock levels.</p>}
              {alerts.slice(0, 30).map(({ p, s }) => (
                <button
                  key={p.id}
                  onClick={() => { setBell(false); nav(`/inventory?status=${s}`); }}
                  className="flex w-full items-center gap-3 border-b border-line/60 px-4 py-2.5 text-left hover:bg-card"
                >
                  <AlertTriangle className={`h-4 w-4 shrink-0 ${s === 'out' ? 'text-bad' : 'text-warn'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{p.product_name}</span>
                    <span className="text-xs text-muted">{s === 'out' ? 'Out of stock' : `Low: ${p.quantity} ${p.unit} (min ${p.minimum_stock})`}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="relative" ref={menuRef}>
        <button
          onClick={() => setMenu((v) => !v)}
          className="flex items-center gap-2 rounded-lg border border-line bg-card py-1.5 pl-1.5 pr-3 transition-colors hover:border-gold/50"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-gold/50 bg-gold/10 font-display text-xs font-semibold text-gold">
            {(profile?.full_name ?? '?').trim().charAt(0).toUpperCase()}
          </span>
          <span className="hidden max-w-[120px] truncate text-sm sm:block">{profile?.full_name}</span>
        </button>
        {menu && (
          <div className="absolute right-0 top-12 z-30 w-60 rounded-xl border border-line bg-panel py-1 shadow-2xl animate-pop">
            <div className="border-b border-line px-4 py-3">
              <div className="truncate text-sm font-medium">{profile?.full_name}</div>
              <div className="truncate text-xs text-muted">{profile?.email}</div>
              <div className="mt-1 text-[11px] uppercase tracking-wider text-gold">{profile ? ROLE_LABEL[profile.role] : ''}</div>
            </div>
            <button className="flex w-full items-center gap-2 px-4 py-2.5 text-sm hover:bg-card" onClick={() => { setMenu(false); nav('/settings'); }}>
              <Cog className="h-4 w-4 text-muted" /> Settings
            </button>
            <button className="flex w-full items-center gap-2 px-4 py-2.5 text-sm hover:bg-card" onClick={async () => { await signOut(); nav('/login'); }}>
              <LogOut className="h-4 w-4 text-muted" /> Log out
            </button>
          </div>
        )}
      </div>

      {search && <SearchPalette onClose={() => setSearch(false)} />}
    </header>
  );
}
