import { Navigate, Route, Routes } from 'react-router-dom';
import { isConfigured } from './lib/supabase';
import ProtectedRoute from './components/ProtectedRoute';
import AppLayout from './components/layout/AppLayout';
import Login from './pages/Login';
import ResetPassword from './pages/ResetPassword';
import Dashboard from './pages/Dashboard';
import Inventory from './pages/Inventory';
import StockIn from './pages/StockIn';
import StockOut from './pages/StockOut';
import StockHistory from './pages/StockHistory';
import Reports from './pages/Reports';
import UserManagement from './pages/UserManagement';
import Settings from './pages/Settings';

function SetupNeeded() {
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="card max-w-lg p-8">
        <h1 className="font-display text-2xl text-gold">Supabase is not configured</h1>
        <p className="mt-3 text-sm text-muted">
          Set <code className="text-gold-light">VITE_SUPABASE_URL</code> and{' '}
          <code className="text-gold-light">VITE_SUPABASE_ANON_KEY</code> (copy <code>.env.example</code> to{' '}
          <code>.env.local</code> for local work, or add them as GitHub repository secrets for deployment), then rebuild.
          See the README for the full setup.
        </p>
      </div>
    </div>
  );
}

export default function App() {
  if (!isConfigured) return <SetupNeeded />;
  return (
    <Routes>
      <Route path="/login" element={<Login portal="user" />} />
      <Route path="/admin-login" element={<Login portal="admin" />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
        <Route index element={<Dashboard />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="stock-in" element={<StockIn />} />
        <Route path="stock-out" element={<StockOut />} />
        <Route path="history" element={<StockHistory />} />
        <Route path="reports" element={<ProtectedRoute need="canViewReports"><Reports /></ProtectedRoute>} />
        <Route path="users" element={<ProtectedRoute need="canManageUsers"><UserManagement /></ProtectedRoute>} />
        <Route path="settings" element={<Settings />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
