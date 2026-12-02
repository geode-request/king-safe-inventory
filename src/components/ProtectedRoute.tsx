import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Spinner } from './ui';

type Need = 'canEditProducts' | 'canViewReports' | 'canManageUsers';

export default function ProtectedRoute({ children, need }: { children: ReactNode; need?: Need }) {
  const { session, profile, loading, perms } = useAuth();
  const loc = useLocation();

  if (loading) {
    return <div className="flex h-full items-center justify-center"><Spinner label="Loading…" /></div>;
  }
  if (!session || !profile) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (need && !perms[need]) return <Navigate to="/" replace />;
  return <>{children}</>;
}
