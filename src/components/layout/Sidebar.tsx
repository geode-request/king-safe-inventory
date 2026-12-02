import { NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Table2, PackagePlus, PackageMinus, History, BarChart3, Users, Settings, LogOut, type LucideIcon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ROLE_LABEL } from '../../lib/types';

interface Item { to: string; label: string; icon: LucideIcon; show: boolean; end?: boolean }

export default function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { profile, perms, signOut } = useAuth();
  const nav = useNavigate();

  const items: Item[] = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, show: true, end: true },
    { to: '/inventory', label: 'Inventory', icon: Table2, show: true },
    { to: '/stock-in', label: 'Stock In', icon: PackagePlus, show: true },
    { to: '/stock-out', label: 'Stock Out', icon: PackageMinus, show: true },
    { to: '/history', label: 'Stock History', icon: History, show: true },
    { to: '/reports', label: 'Reports', icon: BarChart3, show: perms.canViewReports },
    { to: '/users', label: 'User Management', icon: Users, show: perms.canManageUsers },
    { to: '/settings', label: 'Settings', icon: Settings, show: true },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line p-4">
        <div className="overflow-hidden rounded-lg border border-gold/30 bg-black">
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="King Safe" className="mx-auto h-16 w-auto object-contain" />
        </div>
        <div className="mt-3 text-center">
          <div className="font-display text-lg font-semibold tracking-[0.2em] text-gold">KING SAFE</div>
          <div className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.22em] text-muted">Inventory Management</div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {items.filter((i) => i.show).map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to} to={to} end={end} onClick={onNavigate}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-lg border-l-2 px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'border-gold bg-gold/10 text-gold-light'
                  : 'border-transparent text-[#c4c4c4] hover:bg-card hover:text-white'
              }`
            }
          >
            <Icon className="h-[18px] w-[18px]" />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-3 rounded-lg bg-card px-3 py-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gold/50 bg-gold/10 font-display text-sm font-semibold text-gold">
            {(profile?.full_name ?? '?').trim().charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-white">{profile?.full_name}</div>
            <div className="text-[11px] uppercase tracking-wider text-gold/80">{profile ? ROLE_LABEL[profile.role] : ''}</div>
          </div>
          <button
            title="Log out" aria-label="Log out"
            onClick={async () => { await signOut(); nav('/login'); }}
            className="rounded-md p-2 text-muted transition-colors hover:bg-panel hover:text-gold"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
